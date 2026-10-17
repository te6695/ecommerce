import base64
import logging
import random
import socket
import time
from datetime import timedelta
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.shortcuts import get_object_or_404
from django.utils import timezone

from google.auth import exceptions as gexceptions
from google.oauth2 import id_token
from google.oauth2.credentials import Credentials
from google.auth.transport import requests as grequests
from googleapiclient.discovery import build

from rest_framework import status
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from store.models import Order

from .models import (
    Role, UserPermission, PermissionCatalog,
    PasswordResetOTP, AccountAppeal,
)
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
    SetPasswordSerializer,
    RequestPasswordResetSerializer,
    VerifyOTPSerializer,
    ResetPasswordWithOTPSerializer,
)

User = get_user_model()
logger = logging.getLogger(__name__)

ACTIVE_ORDER_STATUSES = [
    "pending", "paid", "processing", "shipped", "refund_requested",
]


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
# OTP EMAIL — via Gmail API (HTTPS)
# ============================================================
class OTPDeliveryError(Exception):
    """
    Raised when OTP delivery fails. Carries a `code` used by the
    view to return a specific, user-safe message.
    """
    def __init__(self, code: str, user_msg: str, detail: str = ""):
        super().__init__(detail or user_msg)
        self.code = code              # machine-readable
        self.user_msg = user_msg      # safe to show the user
        self.detail = detail          # for logs only


def _gmail_service():
    """
    Build a Gmail API service client from the stored refresh token.
    Uses HTTPS (port 443) — works on Windows, Linux, Render, anywhere.
    """
    creds = Credentials(
        token=None,
        refresh_token=settings.GOOGLE_REFRESH_TOKEN,
        client_id=settings.GOOGLE_CLIENT_ID,
        client_secret=settings.GOOGLE_CLIENT_SECRET,
        token_uri="https://oauth2.googleapis.com/token",
        scopes=["https://www.googleapis.com/auth/gmail.send"],
    )
    return build("gmail", "v1", credentials=creds, cache_discovery=False)


def send_otp_email(user, code: str, expiry_minutes: int = 10) -> None:
    """
    Send the OTP via the Gmail API (HTTPS).
    Raises OTPDeliveryError with a specific code on failure.
    """
    mode = getattr(settings, "EMAIL_MODE", "local").lower()

    # --- console mode: print to terminal, don't call Gmail ---
    if mode == "console":
        print(f"\n=== [OTP][CONSOLE] {user.email} → {code} ===\n")
        logger.info(f"[OTP][CONSOLE] {user.email} → {code}")
        return

    # --- sanity check: credentials must be present ---
    missing = [
        name for name in (
            "GOOGLE_CLIENT_ID",
            "GOOGLE_CLIENT_SECRET",
            "GOOGLE_REFRESH_TOKEN",
            "GOOGLE_SENDER_EMAIL",
        )
        if not getattr(settings, name, None)
    ]
    if missing:
        raise OTPDeliveryError(
            "no_credentials",
            "Email delivery is not configured. Please contact support.",
            f"Missing settings: {', '.join(missing)}",
        )

    # --- build the MIME message ---
    msg = MIMEMultipart("alternative")
    msg["To"] = user.email
    msg["From"] = settings.GOOGLE_SENDER_EMAIL
    msg["Subject"] = "Your password reset code"

    text_body = (
        f"Hi {user.full_name or 'there'},\n\n"
        f"Your password reset code is: {code}\n"
        f"It expires in {expiry_minutes} minutes.\n\n"
        "If you didn't request this, ignore this email."
    )

    html_body = f"""
        <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px">
          <h2 style="color:#111;margin:0 0 8px">Password reset code</h2>
          <p style="color:#444">Hi {user.full_name or 'there'},</p>
          <p style="color:#444">Your password reset code is:</p>
          <p style="font-size:32px;font-weight:bold;letter-spacing:6px;
                    background:#f3f4f6;padding:16px 24px;border-radius:8px;
                    text-align:center;color:#111;margin:16px 0">{code}</p>
          <p style="color:#666">This code expires in {expiry_minutes} minutes.</p>
          <p style="color:#999;font-size:12px;margin-top:24px">
            If you didn't request this, ignore this email.
          </p>
        </div>
    """

    msg.attach(MIMEText(text_body, "plain"))
    msg.attach(MIMEText(html_body, "html"))

    raw = base64.urlsafe_b64encode(msg.as_bytes()).decode("utf-8")

    # --- send via Gmail API ---
    try:
        service = _gmail_service()
        service.users().messages().send(
            userId="me", body={"raw": raw}
        ).execute()
        logger.info(f"[OTP][GMAIL_API] Sent to {user.email}")
        return

    except Exception as e:
        err_str = str(e).lower()

        if "invalid_grant" in err_str:
            raise OTPDeliveryError(
                "gmail_invalid_grant",
                "Email service needs re-authentication. Please contact support.",
                f"Refresh token invalid or revoked: {e}",
            )
        if "insufficient" in err_str or "forbidden" in err_str or "403" in err_str:
            raise OTPDeliveryError(
                "gmail_forbidden",
                "Email service is not authorized to send. Please contact support.",
                f"Gmail API forbidden: {e}",
            )
        if "quota" in err_str or "rate" in err_str or "429" in err_str:
            raise OTPDeliveryError(
                "gmail_rate_limit",
                "Too many emails sent recently. Please try again later.",
                f"Gmail rate limit: {e}",
            )
        if "invalid to" in err_str or "invalid recipient" in err_str:
            raise OTPDeliveryError(
                "gmail_recipient",
                "Invalid recipient email address.",
                f"Gmail recipient error: {e}",
            )

        raise OTPDeliveryError(
            "gmail_generic",
            "Could not send the reset email. Please try again in a moment.",
            f"Gmail API error: {e}",
        )


# ============================================================
# GOOGLE TOKEN VERIFICATION — module-level helpers + retry
# ============================================================
_google_request = grequests.Request()
_orig_getaddrinfo = socket.getaddrinfo


def _ipv4_first_getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
    """
    Prefer IPv4 to avoid intermittent WinError 10054 on Windows
    when Google's cert endpoint is reached over a broken IPv6 route.
    """
    if family == 0:
        try:
            infos = _orig_getaddrinfo(
                host, port, socket.AF_INET, type, proto, flags
            )
            if infos:
                return infos
        except socket.gaierror:
            pass
    return _orig_getaddrinfo(host, port, family, type, proto, flags)


def _verify_google_token(raw_token: str, max_attempts: int = 3):
    """
    Verify a Google ID token with retries on transient network errors.
    """
    last_err = None

    original = socket.getaddrinfo
    socket.getaddrinfo = _ipv4_first_getaddrinfo
    try:
        for attempt in range(1, max_attempts + 1):
            try:
                return id_token.verify_oauth2_token(
                    raw_token,
                    _google_request,
                    settings.GOOGLE_OAUTH_CLIENT_ID,
                    clock_skew_in_seconds=10,
                )
            except gexceptions.TransportError as e:
                last_err = e
                logger.warning(
                    f"[Google] transport error "
                    f"(attempt {attempt}/{max_attempts}): {e}"
                )
                if attempt < max_attempts:
                    time.sleep(1.5 * attempt)
            except (ValueError, gexceptions.GoogleAuthError):
                raise
    finally:
        socket.getaddrinfo = original

    raise gexceptions.TransportError(
        f"Google verification failed after {max_attempts} attempts: "
        f"{last_err}"
    )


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
    permission_classes = [AllowAny]

    def post(self, request):
        token = request.data.get("id_token")
        if not token:
            return error("Missing id_token")

        try:
            info = _verify_google_token(token)
        except gexceptions.TransportError as e:
            logger.error(f"[Google] network failure: {e}")
            return Response(
                {
                    "error": (
                        "Google sign-in is temporarily unavailable. "
                        "Please try again in a moment, or sign in with email."
                    ),
                    "retryable": True,
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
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
            logger.warning(f"[Google] email_verified=False for {email}")

        customer_role = get_customer_role()
        user = User.objects.filter(email__iexact=email).first()

        if user is None:
            try:
                user = User.objects.create_user(
                    email=email,
                    password=None,
                    full_name=full_name,
                    role=customer_role,
                    is_google_user=True,
                    google_id=google_id,
                    is_profile_complete=False,
                )
            except Exception as e:
                logger.exception("[Google] failed to create user")
                return error(f"Could not create account: {e}", 500)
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
        only = request.query_params.get("only")

        qs = User.objects.select_related("role").all().order_by("-date_joined")

        if request.user.role and request.user.role.name != "admin":
            qs = qs.exclude(role__name="admin")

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
    permission_classes = [AllowAny]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        email = (request.data.get("email") or "").lower().strip()
        message = (request.data.get("message") or "").strip()
        document = request.FILES.get("document")

        if not email or not message:
            return error("Email and message are required.")

        user = User.objects.filter(email__iexact=email).first()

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
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "block_customer"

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
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "block_customer"

    def get(self, request):
        count = AccountAppeal.objects.filter(status="pending").count()
        return Response({"pending": count})


class ProfileUpdateView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request):
        user = request.user

        has_active = Order.objects.filter(
            user=user, status__in=ACTIVE_ORDER_STATUSES
        ).exists()

        locked_fields = ["phone", "location"] if has_active else []
        errors = {}
        updated = []

        if "full_name" in request.data:
            new_name = str(request.data.get("full_name", "")).strip()
            if new_name and new_name != user.full_name:
                user.full_name = new_name
                updated.append("full_name")

        if "phone" in request.data:
            if "phone" in locked_fields:
                errors["phone"] = (
                    "Phone cannot be changed while you have an active order "
                    "in shipping."
                )
            else:
                new_phone = str(request.data.get("phone", "")).strip()
                if new_phone != user.phone:
                    user.phone = new_phone
                    updated.append("phone")

        if "location" in request.data:
            if "location" in locked_fields:
                errors["location"] = (
                    "Shipping address cannot be changed while you have an "
                    "active order in shipping."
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


# ============================================================
# SET PASSWORD (for Google users, on complete profile)
# ============================================================
class SetPasswordView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        s = SetPasswordSerializer(data=request.data)
        s.is_valid(raise_exception=True)

        if request.user.has_usable_password():
            return error(
                "You already have a password. Use change-password instead."
            )

        request.user.set_password(s.validated_data["password"])
        request.user.save(update_fields=["password"])
        return Response({"message": "Password set successfully."})


# ============================================================
# PASSWORD RESET VIA OTP
# ============================================================
class RequestPasswordResetView(APIView):
    permission_classes = [AllowAny]
    OTP_EXPIRY_MINUTES = 10

    def post(self, request):
        s = RequestPasswordResetSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        email = s.validated_data["email"]

        user = User.objects.filter(
            email__iexact=email, is_active=True
        ).first()

        if user:
            PasswordResetOTP.objects.filter(
                user=user, is_used=False
            ).update(is_used=True)

            code = f"{random.randint(0, 999999):06d}"
            PasswordResetOTP.objects.create(
                user=user,
                code=code,
                expires_at=timezone.now() + timedelta(
                    minutes=self.OTP_EXPIRY_MINUTES
                ),
            )

            try:
                send_otp_email(user, code, self.OTP_EXPIRY_MINUTES)

            except OTPDeliveryError as e:
                logger.error(
                    f"[OTP] Delivery failed ({e.code}) for {user.email}: "
                    f"{e.detail}"
                )
                return Response(
                    {
                        "error": e.user_msg,
                        "code": e.code,
                    },
                    status=status.HTTP_502_BAD_GATEWAY,
                )

        return Response({
            "message": (
                "If that email exists, a reset code has been sent."
            )
        })


class VerifyOTPView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        s = VerifyOTPSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        return Response({"message": "OTP verified.", "valid": True})


class ResetPasswordView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        s = ResetPasswordWithOTPSerializer(data=request.data)
        s.is_valid(raise_exception=True)

        user = s.validated_data["user"]
        otp = s.validated_data["otp"]

        user.set_password(s.validated_data["new_password"])
        user.must_change_password = False
        user.save(update_fields=["password", "must_change_password"])

        otp.is_used = True
        otp.save(update_fields=["is_used"])

        return Response({
            "message": "Password reset successfully. You can now log in."
        })