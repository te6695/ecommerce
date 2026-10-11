import logging

from .models import AccountAppeal 
from rest_framework.parsers import MultiPartParser, FormParser
from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework import status
from store.models import Order
from rest_framework import status
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from google.oauth2 import id_token
from google.auth.transport import requests as grequests

from .models import Role, UserPermission, PermissionCatalog
from .permissions import HasPermCode
from .serializers import (
    AccountAppealSerializer,
    AppealReviewSerializer,
    CustomerSignupSerializer,
    ProfileCompleteSerializer,
    LoginSerializer,
    ChangePasswordSerializer,
    UserSerializer,
    CreateManagerSerializer,
    PermissionCatalogSerializer,
    UserPermissionSerializer,
    BlockCustomerSerializer,
)

User = get_user_model()
logger = logging.getLogger(__name__)

ACTIVE_ORDER_STATUSES = ["pending", "paid", "processing", "shipped", "refund_requested"]

# ============================================================
# HELPERS
# ============================================================
def issue_tokens(user):
    refresh = RefreshToken.for_user(user)
    return {"access": str(refresh.access_token), "refresh": str(refresh)}


def error(msg, code=400):
    return Response({"error": msg}, status=code)


def get_customer_role():
    """Fetch or lazily create the customer role with its default perms."""
    role, _ = Role.objects.get_or_create(
        name="customer",
        defaults={
            "description": "Buys products online",
            "default_permissions": [
                "browse_products", "place_order", "view_own_orders",
                "cancel_own_order", "request_refund", "view_recommendations",
            ],
            "is_system_role": True,
        },
    )
    return role


# ============================================================
# AUTH
# ============================================================
class CustomerSignupView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        s = CustomerSignupSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        user = s.save()
        return Response(
            {
                "user": UserSerializer(user).data,
                "tokens": issue_tokens(user),
                "next_step": "complete_profile",
            },
            status=status.HTTP_201_CREATED,
        )


class CompleteProfileView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        s = ProfileCompleteSerializer(
            request.user, data=request.data, partial=True
        )
        s.is_valid(raise_exception=True)
        s.save()
        return Response({
            "user": UserSerializer(request.user).data,
            "next_step": "browse",
        })


class LoginView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        s = LoginSerializer(data=request.data)
        s.is_valid(raise_exception=True)

        email = s.validated_data["email"].lower()
        password = s.validated_data["password"]

        user = authenticate(request, email=email, password=password)
        if not user:
            return error("Invalid credentials", status.HTTP_401_UNAUTHORIZED)

        if not user.is_active:
            return error("Account deactivated", status.HTTP_403_FORBIDDEN)

        # Blocked customer check — before issuing tokens
        if user.is_blocked:
            return Response(
                {
                    "error": "Your account has been blocked.",
                    "blocked": True,
                    "block_reason": user.block_reason or "",
                    "support_email": "support@aistore.local",
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        user.last_login = timezone.now()
        user.save(update_fields=["last_login"])

        return Response({
            "user": UserSerializer(user).data,
            "tokens": issue_tokens(user),
            "must_change_password": user.must_change_password,
            "is_profile_complete": user.is_profile_complete,
        })

class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        has_active = Order.objects.filter(
            user=request.user, status__in=ACTIVE_ORDER_STATUSES
        ).exists()

        data = UserSerializer(request.user).data
        data["locked_fields"] = ["phone", "location"] if has_active else []
        return Response(data)


class ChangePasswordView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        s = ChangePasswordSerializer(data=request.data)
        s.is_valid(raise_exception=True)

        if not request.user.check_password(
            s.validated_data["old_password"]
        ):
            return error("Current password is incorrect.")

        request.user.set_password(s.validated_data["new_password"])
        request.user.must_change_password = False
        request.user.save()
        return Response({"message": "Password changed."})


# ============================================================
# GOOGLE AUTH
# ============================================================
class GoogleAuthView(APIView):
    """
    Verifies a Google ID token and logs the user in.
      - New email            → create customer
      - Existing customer    → link Google ID, log in
      - Existing staff/admin → refuse (use password)
    """
    permission_classes = [AllowAny]

    def post(self, request):
        token = request.data.get("id_token")
        if not token:
            return error("Missing id_token")

        try:
            info = id_token.verify_oauth2_token(
                token,
                grequests.Request(),
                settings.GOOGLE_OAUTH_CLIENT_ID,
            )
        except Exception as e:
            logger.warning(f"[Google] token verification failed: {e}")
            return error(f"Invalid Google token: {e}")

        email = info.get("email", "").lower().strip()
        full_name = info.get("name", "").strip()
        google_id = info.get("sub")
        email_verified = info.get("email_verified", False)

        logger.info(
            f"[Google] email={email} verified={email_verified} sub={google_id}"
        )

        if not email:
            return error("No email in Google token.")

        if not email_verified:
            # Log it but don't block — Google verified at signup time.
            logger.warning(f"[Google] email_verified=False for {email}")

        customer_role = get_customer_role()
        user = User.objects.filter(email__iexact=email).first()

        # ---------- New user ----------
        if user is None:
            try:
                user = User.objects.create_user(
                    email=email,
                    password=None,       # manager will set_unusable_password
                    full_name=full_name,
                    role=customer_role,
                    is_google_user=True,
                    google_id=google_id,
                    is_profile_complete=False,
                )
            except Exception as e:
                logger.exception("[Google] failed to create user")
                return error(f"Could not create account: {e}", 500)

        # ---------- Existing user ----------
        else:
            if user.role and user.role.name != "customer":
                return error(
                    "This email belongs to a staff account. "
                    "Please sign in with your password.",
                    status.HTTP_403_FORBIDDEN,
                )

            if not user.is_google_user:
                user.is_google_user = True
                user.google_id = google_id
                user.save(update_fields=["is_google_user", "google_id"])

            if not user.is_active:
              return error("Account deactivated", status.HTTP_403_FORBIDDEN)

            if user.is_blocked:
               return Response(
                {
                    "error": "Your account has been blocked.",
                    "blocked": True,
                    "block_reason": user.block_reason or "",
                    "support_email": "support@aistore.local",
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        user.last_login = timezone.now()
        user.save(update_fields=["last_login"])

        return Response({
            "user": UserSerializer(user).data,
            "tokens": issue_tokens(user),
            "is_new": not user.is_profile_complete,
        })


# ============================================================
# ADMIN: USERS
# ============================================================
class UserListView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_users"

    def get(self, request):
        role_filter = request.query_params.get("role")
        only = request.query_params.get("only")   # "staff" | "customers"

        qs = User.objects.select_related("role").all().order_by("-date_joined")

        # Non-admins never see other admins
        if request.user.role and request.user.role.name != "admin":
            qs = qs.exclude(role__name="admin")

        # Separate staff from customers
        if only == "staff":
            qs = qs.exclude(role__name="customer")
        elif only == "customers":
            qs = qs.filter(role__name="customer")

        if role_filter:
            qs = qs.filter(role__name=role_filter)

        return Response(UserSerializer(qs, many=True).data)


class CreateManagerView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_users"

    def post(self, request):
        s = CreateManagerSerializer(
            data=request.data, context={"request": request}
        )
        s.is_valid(raise_exception=True)
        user = s.save()
        # TODO: send email with temp password
        return Response(UserSerializer(user).data, status=201)


class BlockCustomerView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "block_customer"

    def post(self, request, user_id):
        target = get_object_or_404(User, id=user_id)

        if target.id == request.user.id:
            return error("You cannot block your own account.")

        if target.role and target.role.name == "admin":
            return error(
                "Admin accounts cannot be blocked.",
                status.HTTP_403_FORBIDDEN,
            )

        if target.role and target.role.name != "customer":
            return error(
                "Only customer accounts can be blocked. "
                "Revoke permissions instead.",
                status.HTTP_403_FORBIDDEN,
            )

        s = BlockCustomerSerializer(data=request.data)
        s.is_valid(raise_exception=True)

        target.is_blocked = s.validated_data["is_blocked"]
        target.block_reason = s.validated_data.get("block_reason", "")
        target.blocked_at = timezone.now() if target.is_blocked else None
        target.save()

        return Response(UserSerializer(target).data)


# ============================================================
# ADMIN: PERMISSIONS
# ============================================================
class PermissionCatalogView(APIView):
    """
    GET /api/auth/permissions/catalog/
        → all permissions (for staff)
    GET /api/auth/permissions/catalog/?scope=customer
        → only customer.* permissions
    """
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_permissions"

    def get(self, request):
        qs = PermissionCatalog.objects.all()

        scope = request.query_params.get("scope")
        if scope:
            qs = qs.filter(category=scope)

        return Response(PermissionCatalogSerializer(qs, many=True).data)

class UserOverrideListView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_permissions"

    def get(self, request, user_id):
        qs = UserPermission.objects.filter(user_id=user_id)
        return Response(UserPermissionSerializer(qs, many=True).data)


class OverrideCreateUpdateView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_permissions"

    def post(self, request):
        s = UserPermissionSerializer(
            data=request.data, context={"request": request}
        )
        s.is_valid(raise_exception=True)
        obj = s.save()
        return Response(
            UserPermissionSerializer(obj).data, status=201
        )


class OverrideDeleteView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_permissions"

    def delete(self, request, override_id):
        UserPermission.objects.filter(id=override_id).delete()
        return Response(status=204)



# ============================================================
# APPEALS (public — for blocked customers)
# ============================================================
class AccountAppealView(APIView):
    """
    Public endpoint. A blocked customer sends:
      - email       (identifies them)
      - message     (their explanation)
      - document    (optional file: ID / passport / license)

    Returns 201 regardless of whether the email matches a blocked user,
    to avoid leaking which emails are blocked (prevents enumeration).
    """
    permission_classes = [AllowAny]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        email = (request.data.get("email") or "").lower().strip()
        message = (request.data.get("message") or "").strip()
        document = request.FILES.get("document")

        if not email or not message:
            return error("Email and message are required.")

        user = User.objects.filter(email__iexact=email).first()

        # Only store if the user exists AND is currently blocked
        if user and user.is_blocked:
            AccountAppeal.objects.create(
                user=user,
                message=message,
                document=document,
            )

        return Response(
            {"message": "Appeal submitted. Our admin will review it shortly."},
            status=201,
        )


# ============================================================
# APPEALS (admin — list + review)
# ============================================================
class AdminAppealListView(APIView):
    """
    Admin-only list of appeals. Query params:
      ?status=pending|approved|rejected|all
      ?only_blocked=true|false    (default: pending only)
    """
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "block_customer"   # use block_customer as the gate

    def get(self, request):
        status_filter = request.query_params.get("status", "pending")
        qs = AccountAppeal.objects.select_related(
            "user", "reviewed_by"
        ).all()

        if status_filter != "all":
            qs = qs.filter(status=status_filter)

        return Response(
            AccountAppealSerializer(
                qs, many=True, context={"request": request}
            ).data
        )


class AdminAppealReviewView(APIView):
    """Admin approves or rejects an appeal."""
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "block_customer"

    def post(self, request, appeal_id):
        appeal = get_object_or_404(AccountAppeal, id=appeal_id)

        s = AppealReviewSerializer(data=request.data)
        s.is_valid(raise_exception=True)

        if appeal.status != "pending":
            return error(
                f"This appeal was already {appeal.status}.",
                status=400,
            )

        action = s.validated_data["action"]
        note = s.validated_data.get("note", "")

        if action == "approve":
            appeal.approve(request.user, note)
        else:
            appeal.reject(request.user, note)

        return Response(
            AccountAppealSerializer(
                appeal, context={"request": request}
            ).data
        )


class AdminPendingAppealCountView(APIView):
    """Quick count for the navbar / dashboard badge."""
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "block_customer"

    def get(self, request):
        count = AccountAppeal.objects.filter(status="pending").count()
        return Response({"pending": count})

class ProfileUpdateView(APIView):
    """
    PATCH /auth/profile/
    Body: { full_name?, phone?, location? }
    - email is NOT accepted (read-only)
    - phone / location cannot be changed while the user has an active order in shipping
    """
    permission_classes = [IsAuthenticated]

    def patch(self, request):
        user = request.user

        has_active = Order.objects.filter(
            user=user, status__in=ACTIVE_ORDER_STATUSES
        ).exists()

        locked_fields = ["phone", "location"] if has_active else []
        errors = {}
        updated = []

        # --- full_name (always editable) ---
        if "full_name" in request.data:
            new_name = str(request.data.get("full_name", "")).strip()
            if new_name and new_name != user.full_name:
                user.full_name = new_name
                updated.append("full_name")

        # --- phone (locked if active shipping) ---
        if "phone" in request.data:
            if "phone" in locked_fields:
                errors["phone"] = (
                    "Phone cannot be changed while you have an active order in shipping."
                )
            else:
                new_phone = str(request.data.get("phone", "")).strip()
                if new_phone != user.phone:
                    user.phone = new_phone
                    updated.append("phone")

        # --- location (locked if active shipping) ---
        if "location" in request.data:
            if "location" in locked_fields:
                errors["location"] = (
                    "Shipping address cannot be changed while you have an active order in shipping."
                )
            else:
                new_location = str(request.data.get("location", "")).strip()
                if new_location != user.location:
                    user.location = new_location
                    updated.append("location")

        if errors:
            return Response(
                {"errors": errors, "updated": updated},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if updated:
            user.save(update_fields=updated)

        return Response({
            "updated": updated,
            "locked_fields": locked_fields,
            "user": UserSerializer(user).data,
        })