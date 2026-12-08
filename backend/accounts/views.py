import jwt
import pyotp
import hashlib
import hmac
import qrcode
import io
import secrets
import base64
import logging
import random
import socket
import time
import os
import requests 
from .email_utils import OTPDeliveryError, send_otp_email
from datetime import timedelta
import json

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.shortcuts import get_object_or_404
from django.utils import timezone

from google.auth import exceptions as gexceptions
from google.oauth2 import id_token
from google.auth.transport import requests as grequests
from rest_framework import status
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from django.db.models import Sum
from store.models import Order, Product

from .models import (
    Role, UserPermission, PermissionCatalog,
    PasswordResetOTP, AccountAppeal,
    Notification, SystemSettings,
)

from rest_framework.permissions import IsAdminUser
from .serializers import SystemSettingsSerializer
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
    VerifySignupOTPSerializer,
    ResendSignupOTPSerializer,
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
# SYSTEM SETTINGS
# ============================================================
class SystemSettingsView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        settings = SystemSettings.load()
        return Response(SystemSettingsSerializer(settings).data)

    def patch(self, request):
        settings = SystemSettings.load()
        serializer = SystemSettingsSerializer(settings, data=request.data, partial=True)
        if serializer.is_valid():
            serializer.save()
            return Response(serializer.data)
        return Response(serializer.errors, status=400)


# ============================================================
# 2FA — SETUP
# ============================================================
class Setup2FAView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user
        if user.two_factor_enabled:
            return Response({"error": "2FA is already enabled."}, status=400)

        secret = pyotp.random_base32()
        user.two_factor_secret = secret

        raw_codes = [secrets.token_hex(4).upper() for _ in range(10)]
        user.backup_codes = raw_codes
        user.save()

        totp = pyotp.TOTP(secret)
        provisioning_uri = totp.provisioning_uri(
            name=user.email,
            issuer_name="Store",
        )

        img = qrcode.make(provisioning_uri)
        buffer = io.BytesIO()
        img.save(buffer, format="PNG")
        qr_base64 = base64.b64encode(buffer.getvalue()).decode("utf-8")

        return Response({
            "secret": secret,
            "qr_code": f"data:image/png;base64,{qr_base64}",
            "backup_codes": raw_codes,
        })


class Verify2FASetupView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user
        code = request.data.get("code")

        if not user.two_factor_secret:
            return Response({"error": "2FA setup not started."}, status=400)

        totp = pyotp.TOTP(user.two_factor_secret)
        if totp.verify(code):
            user.two_factor_enabled = True
            user.save()
            return Response({"message": "2FA successfully enabled."})

        return Response({"error": "Invalid code. Please try again."}, status=400)


class Disable2FAView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user
        code = (request.data.get("code") or "").strip()

        if not user.two_factor_enabled:
            return Response({"error": "2FA is not enabled."}, status=400)

        totp = pyotp.TOTP(user.two_factor_secret)
        if not totp.verify(code):
            return Response({"error": "Invalid code."}, status=400)

        user.two_factor_enabled = False
        user.two_factor_secret = None
        user.backup_codes = []
        user.save(update_fields=[
            "two_factor_enabled", "two_factor_secret", "backup_codes",
        ])
        return Response({"message": "2FA disabled."})


# ============================================================
# GOOGLE TOKEN VERIFICATION
# ============================================================
_google_request = grequests.Request()
_orig_getaddrinfo = socket.getaddrinfo

def _ipv4_first_getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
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
        # 1. Check System Settings
        sys_settings = SystemSettings.load()
        if not sys_settings.system_signup_enabled or not sys_settings.allow_customer_signup:
            reason = sys_settings.block_reason or "New registrations are temporarily disabled."
            return Response({"error": reason}, status=status.HTTP_403_FORBIDDEN)

        s = CustomerSignupSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        user = s.save()

        Notification.objects.create(
            user=user,
            notification_type="account",
            title="Welcome to our Store",
            message=(
                "Your account has been created successfully. "
                "you can start shopping."
            ),
            link="/",
            metadata={
                "event": "customer_registered",
            },
        )

        return Response(
            {
                "message": "Verification code sent to your email.",
                "email": user.email,
                "next_step": "verify_email",
            },
            status=status.HTTP_201_CREATED,
        )

class CompleteProfileView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        # Check settings
        sys_settings = SystemSettings.load()
        
        # If signup is disabled AND this user is new (not profile complete yet)
        if not sys_settings.system_signup_enabled and not request.user.is_profile_complete:
             if not (request.user.is_superuser or (request.user.role and request.user.role.name == "admin")):
                return Response(
                    {
                        "error": sys_settings.block_reason or "New registrations are temporarily disabled.",
                        "maintenance": True,
                        "schedule": sys_settings.maintenance_scheduled_at.isoformat() if sys_settings.maintenance_scheduled_at else None,
                        "support_email": sys_settings.support_email,
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )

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
            try:
                target_user = User.objects.get(email__iexact=email)
                is_admin = target_user.is_superuser or (target_user.role and target_user.role.name == "admin")
                
                if not is_admin:
                    if target_user.last_failed_login and timezone.now() - target_user.last_failed_login > timedelta(hours=1):
                        target_user.failed_login_attempts = 0

                    target_user.failed_login_attempts += 1
                    target_user.last_failed_login = timezone.now()

                    # Auto-block after 5 attempts
                    if target_user.failed_login_attempts >= 5:
                        target_user.is_blocked = True
                        target_user.block_reason = "Auto-blocked due to 5 consecutive failed login attempts."
                        target_user.blocked_at = timezone.now()
                        target_user.save()
                        return Response(
                            {
                                "error": "Account locked due to too many failed attempts.",
                                "blocked": True,
                                "block_reason": target_user.block_reason,
                                "support_email": sys_settings.support_email
                            }, 
                            status=status.HTTP_403_FORBIDDEN
                        )
                    
                    target_user.save()
                    
                    # RETURN REMAINING ATTEMPTS
                    attempts_left = max(0, 5 - target_user.failed_login_attempts)
                    return Response(
                        {"error": f"Invalid credentials. You have {attempts_left} attempts remaining.", "attempts_left": attempts_left},
                        status=status.HTTP_401_UNAUTHORIZED
                    )
            except User.DoesNotExist:
                pass
            
            return error("Invalid credentials", status.HTTP_401_UNAUTHORIZED)
        # 3. Check System Settings (BYPASS FOR ADMINS)
        is_admin = user.is_superuser or (user.role and user.role.name == "admin")
        
        if not is_admin:
            sys_settings = SystemSettings.load()
            if not sys_settings.system_login_enabled:
                reason = sys_settings.block_reason or "System is under maintenance."
                if sys_settings.maintenance_scheduled_at:
                    reason += f" Expected back online: {sys_settings.maintenance_scheduled_at.strftime('%Y-%m-%d %H:%M')}."
                return Response(
                    {"error": reason, "maintenance": True},
                    status=status.HTTP_403_FORBIDDEN,
                )

        # 4. Standard Checks (Active, Verified, Blocked)
        if not user.is_active:
            return error("Account deactivated", status.HTTP_403_FORBIDDEN)

        if not user.is_email_verified and not is_admin:
            return Response(
                {
                    "error": "Please verify your email first.",
                    "needs_email_verification": True,
                    "email": user.email,
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        if user.is_blocked:
            # Admins can never be manually blocked either (failsafe)
            if not is_admin:
                return Response(
                    {
                        "error": "Your account has been blocked.",
                        "blocked": True,
                        "block_reason": user.block_reason or "",
                        "support_email": sys_settings.support_email,
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )

        # --- 2FA CHECK ---
        if user.two_factor_enabled:
            return Response({
                "requires_2fa": True,
                "email": user.email,
            })

        # 5. Success - Reset Attempts
        user.last_login = timezone.now()
        user.failed_login_attempts = 0
        user.save(update_fields=["last_login", "failed_login_attempts"])

        return Response({
            "user": UserSerializer(user).data,
            "tokens": issue_tokens(user),
            "must_change_password": user.must_change_password,
            "is_profile_complete": user.is_profile_complete,
        })
class TwoFactorLoginView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        email = (request.data.get("email") or "").lower().strip()
        code = (request.data.get("code") or "").strip()
        is_backup = bool(request.data.get("is_backup", False))

        if not email or not code:
            return Response({"error": "Email and code are required."}, status=400)

        try:
            user = User.objects.get(email__iexact=email)
        except User.DoesNotExist:
            return Response({"error": "User not found."}, status=404)

        if not user.is_active:
            return Response({"error": "Account deactivated."}, status=403)

        if user.is_blocked:
            return Response(
                {
                    "error": "Your account has been blocked.",
                    "blocked": True,
                    "block_reason": user.block_reason or "",
                    "support_email": sys_settings.support_email,
                },
                status=403,
            )

        if not user.two_factor_enabled:
            return Response(
                {"error": "2FA not enabled for this user."}, status=400
            )

        valid = False

        if is_backup:
            if code.upper() in (user.backup_codes or []):
                valid = True
                codes = list(user.backup_codes)
                codes.remove(code.upper())
                user.backup_codes = codes
                user.save(update_fields=["backup_codes"])
        else:
            totp = pyotp.TOTP(user.two_factor_secret)
            if totp.verify(code, valid_window=1):
                valid = True

        if not valid:
            return Response({"error": "Invalid 2FA code."}, status=400)

        user.last_login = timezone.now()
        user.failed_login_attempts = 0 # Reset failed attempts on successful 2FA
        user.save(update_fields=["last_login", "failed_login_attempts"])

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

# ============================================================
# NOTIFICATIONS
# ============================================================
class NotificationListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        qs = Notification.objects.filter(
            user=request.user
        ).order_by("-created_at")

        unread_only = request.query_params.get("unread")

        if unread_only == "true":
            qs = qs.filter(is_read=False)

        notifications = []

        for notification in qs[:100]:
            notifications.append({
                "id": str(notification.id),
                "notification_type": notification.notification_type,
                "title": notification.title,
                "message": notification.message,
                "link": notification.link,
                "metadata": notification.metadata or {},
                "is_read": notification.is_read,
                "created_at": notification.created_at,
                "read_at": notification.read_at,
            })

        unread_count = Notification.objects.filter(
            user=request.user,
            is_read=False,
        ).count()

        return Response({
            "notifications": notifications,
            "unread_count": unread_count,
        })


class NotificationMarkReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, notification_id):
        notification = get_object_or_404(
            Notification,
            id=notification_id,
            user=request.user,
        )

        if not notification.is_read:
            notification.is_read = True
            notification.read_at = timezone.now()
            notification.save(
                update_fields=["is_read", "read_at"]
            )

        return Response({
            "message": "Notification marked as read.",
            "id": str(notification.id),
            "is_read": True,
        })


class NotificationMarkAllReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        now = timezone.now()

        updated = Notification.objects.filter(
            user=request.user,
            is_read=False,
        ).update(
            is_read=True,
            read_at=now,
        )

        return Response({
            "message": "All notifications marked as read.",
            "updated": updated,
        })


class NotificationUnreadCountView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        count = Notification.objects.filter(
            user=request.user,
            is_read=False,
        ).count()

        return Response({
            "unread_count": count,
        })

class NotificationDeleteView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, notification_id):
        notification = get_object_or_404(
            Notification,
            id=notification_id,
            user=request.user,
        )

        notification.delete()

        return Response(
            {
                "message": "Notification deleted.",
                "id": str(notification_id),
            },
            status=status.HTTP_204_NO_CONTENT,
        )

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

        if not email:
            return error("No email in Google token.")

        customer_role = get_customer_role()
        user = User.objects.filter(email__iexact=email).first()

        # ======================================================
        # SYSTEM SETTINGS CHECK
        # ======================================================
        sys_settings = SystemSettings.load()
        is_admin = user and (user.is_superuser or (user.role and user.role.name == "admin"))

        # If creating a new user (Signup)
        if user is None:
            if not sys_settings.system_signup_enabled or not sys_settings.allow_customer_signup:
                return Response(
                    {
                        "error": sys_settings.block_reason or "New registrations are temporarily disabled.",
                        "maintenance": True,
                        "schedule": sys_settings.maintenance_scheduled_at.isoformat() if sys_settings.maintenance_scheduled_at else None,
                        "support_email": sys_settings.support_email,
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )

        # If existing user (Login)
        else:
            if not is_admin and not sys_settings.system_login_enabled:
                return Response(
                    {
                        "error": sys_settings.block_reason or "System is under maintenance.",
                        "maintenance": True,
                        "schedule": sys_settings.maintenance_scheduled_at.isoformat() if sys_settings.maintenance_scheduled_at else None,
                        "support_email": sys_settings.support_email,
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )

            if not user.is_google_user:
                user.is_google_user = True
                user.google_id = google_id
                user.save(update_fields=["is_google_user", "google_id"])

            if not user.is_email_verified:
                user.is_email_verified = True
                user.save(update_fields=["is_email_verified"])

            if not user.is_active:
                return error("Account deactivated", status.HTTP_403_FORBIDDEN)

            if user.is_blocked:
                return Response(
                    {
                        "error": "Your account has been blocked.",
                        "blocked": True,
                        "block_reason": user.block_reason or "",
                        "support_email": sys_settings.support_email,
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )

        # --- 2FA CHECK (must match password login) ---
        if user and user.two_factor_enabled:
            return Response({
                "requires_2fa": True,
                "email": user.email,
            })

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
                    is_email_verified=True, 
                ) 
            except Exception as e:
                logger.exception("[Google] failed to create user")
                return error(f"Could not create account: {e}", 500)

        user.last_login = timezone.now()
        user.failed_login_attempts = 0
        user.save(update_fields=["last_login", "failed_login_attempts"])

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
        target.failed_login_attempts = 0 # Reset attempts when admin blocks/unblocks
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
        return Response(UserPermissionSerializer(obj).data, status=201)


class OverrideDeleteView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_permissions"

    def delete(self, request, override_id):
        UserPermission.objects.filter(id=override_id).delete()
        return Response(status=204)


# ============================================================
# APPEALS (public)
# ============================================================
class AccountAppealView(APIView):
    permission_classes = [AllowAny]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        email = (request.data.get("email") or "").lower().strip()
        message = (request.data.get("message") or "").strip()
        document = request.FILES.get("document")

        if not email or not message or not document:
            return error("All fields are required.")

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
# APPEALS (admin)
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


# ============================================================
# PROFILE UPDATE
# ============================================================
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
# SET PASSWORD (for Google users)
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


class RequestPasswordResetView(APIView):
    permission_classes = [AllowAny]
    OTP_EXPIRY_MINUTES = 10

    def post(self, request):
        s = RequestPasswordResetSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        email = s.validated_data["email"].lower().strip()

        user = User.objects.filter(
            email__iexact=email, is_active=True
        ).first()

        if not user:
            return Response(
                {"error": "No account found with this email address."},
                status=status.HTTP_404_NOT_FOUND,
            )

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
                {"error": e.user_msg, "code": e.code},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response({
            "message": "A reset code has been sent to your email.",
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

class GenerateTelegramLinkView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user

        if not user.role or user.role.name != "customer":
            return Response(
                {"error": "Telegram linking is only available for customers."},
                status=status.HTTP_403_FORBIDDEN,
            )

        code = secrets.token_hex(8)
        user.telegram_link_code = code
        user.save(update_fields=["telegram_link_code"])

        bot_username = "dbuis_bot"
        link = f"https://t.me/{bot_username}?start={code}"
        return Response({"link": link})

class TelegramWebhookView(APIView):
    permission_classes = [] 

    def post(self, request):
        data = request.data
        token = getattr(settings, "TELEGRAM_BOT_TOKEN", "")

        if not token:
            print("ERROR: TELEGRAM_BOT_TOKEN is missing from settings.")
            return Response({"ok": False}, status=500)

        if "message" not in data:
            return Response({"ok": True})

        message = data["message"]
        chat_id = message["chat"]["id"]
        text = message.get("text", "").strip()

        print(f" [Telegram Webhook] Received: '{text}' from chat {chat_id}")

        if text == "/start":
            self.send_telegram_message(token, chat_id, 
                "Welcome to  our Store Bot!\n\n")

        elif text.startswith("/start "):
            try:
                code = text.split(" ")[1]
                user = User.objects.get(telegram_link_code=code)
                user.telegram_chat_id = str(chat_id)
                user.telegram_link_code = None 
                user.save()
                
                self.send_telegram_message(token, chat_id, 
                    f" Success! Your Telegram is now linked to {user.email}.\n\n"
                    f"Type /orders to see your recent purchases.")
            except User.DoesNotExist:
                self.send_telegram_message(token, chat_id, " Invalid or expired link code.")

        elif text == "/orders":
            user = User.objects.filter(telegram_chat_id=str(chat_id)).first()
            if not user:
                self.send_telegram_message(token, chat_id, "Please link your account on the website first.")
            else:
                orders = user.orders.all().order_by("created_at")[:3]
                if not orders:
                    self.send_telegram_message(token, chat_id, "You have no recent orders.")
                else:
                    msg = " *Your Recent Orders:*\n\n"
                    for o in orders:
                        msg += f"#{str(o.id)[:8].upper()} - {o.status.upper()} - {o.total_amount} ETB\n"
                    self.send_telegram_message(token, chat_id, msg)
        else:
            self.send_telegram_message(token, chat_id, "Unknown command. Try /orders")

        return Response({"ok": True})

    def send_telegram_message(self, token, chat_id, text):
        url = f"https://api.telegram.org/bot{token}/sendMessage"
        try:
            response = requests.post(url, json={"chat_id": chat_id, "text": text, "parse_mode": "Markdown"}, timeout=10)
            print(f"🤖 [Telegram Send] Status: {response.status_code} | Response: {response.text}")
        except Exception as e:
            print(f" [Telegram Send] Failed: {e}")

class TelegramLoginWidgetView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        data = request.data
        bot_token = getattr(settings, "TELEGRAM_BOT_TOKEN", "")

        if not bot_token:
            return Response({"error": "Telegram not configured."}, status=500)

        received_hash = data.pop("hash", None)
        if not received_hash:
            return Response({"error": "Missing hash."}, status=400)

        data_check_string = "\n".join(
            f"{k}={v}" for k, v in sorted(data.items()) if v is not None
        )
        secret_key = hashlib.sha256(bot_token.encode()).digest()
        calculated_hash = hmac.new(
            secret_key, data_check_string.encode(), hashlib.sha256
        ).hexdigest()

        if calculated_hash != received_hash:
            return Response({"error": "Invalid Telegram data."}, status=400)

        telegram_id = str(data.get("id"))
        first_name = data.get("first_name", "")
        phone_number = data.get("phone_number", "")

        user = User.objects.filter(telegram_chat_id=telegram_id).first()

        if not user:
            email_placeholder = f"tg_{telegram_id}@telegram.local"
            if User.objects.filter(email=email_placeholder).exists():
                user = User.objects.get(email=email_placeholder)
            else:
                customer_role, _ = Role.objects.get_or_create(name="customer")
                user = User.objects.create_user(
                    email=email_placeholder,
                    password=None,
                    full_name=first_name,
                    phone=phone_number,
                    role=customer_role,
                    telegram_chat_id=telegram_id,
                    is_profile_complete=False,
                    is_email_verified=True,
                )
                user.set_unusable_password()
                user.save()
        else:
            if phone_number and not user.phone:
                user.phone = phone_number
                user.save(update_fields=["phone"])

        if user.two_factor_enabled:
            return Response({"requires_2fa": True, "email": user.email})

        user.last_login = timezone.now()
        user.failed_login_attempts = 0
        user.save(update_fields=["last_login", "failed_login_attempts"])

        return Response({
            "user": UserSerializer(user).data,
            "tokens": issue_tokens(user),
            "is_new": not user.is_profile_complete,
            "must_change_password": user.must_change_password,
        })

class VerifySignupOTPView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        s = VerifySignupOTPSerializer(data=request.data)
        s.is_valid(raise_exception=True)

        user = s.validated_data["user"]
        otp = s.validated_data["otp"]

        user.is_email_verified = True
        user.save(update_fields=["is_email_verified"])

        otp.is_used = True
        otp.save(update_fields=["is_used"])

        user.last_login = timezone.now()
        user.failed_login_attempts = 0
        user.save(update_fields=["last_login", "failed_login_attempts"])

        return Response({
            "message": "Email verified successfully.",
            "user": UserSerializer(user).data,
            "tokens": issue_tokens(user),
            "next_step": "complete_profile",
        })


class ResendSignupOTPView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        s = ResendSignupOTPSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        s.save()
        return Response({
            "message": "If that email is registered and unverified, "
                       "a new code has been sent."
        })

class StaffProfileUpdateView(APIView):
    permission_classes = [IsAuthenticated]

    ALLOWED_FIELDS = {"full_name", "phone", "location"}

    def patch(self, request):
        user = request.user

        if user.role and user.role.name == "customer":
            return Response(
                {"error": "Use the customer profile endpoint."},
                status=status.HTTP_403_FORBIDDEN,
            )

        unknown = set(request.data.keys()) - self.ALLOWED_FIELDS
        if unknown:
            return Response(
                {"error": f"Fields not allowed: {', '.join(sorted(unknown))}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        errors = {}
        updated = []

        if "full_name" in request.data:
            new_name = str(request.data["full_name"]).strip()
            if not new_name:
                errors["full_name"] = "Full name cannot be empty."
            elif new_name != user.full_name:
                user.full_name = new_name
                updated.append("full_name")

        if "phone" in request.data:
            new_phone = str(request.data["phone"]).strip()
            digits = (
                new_phone.replace("+", "").replace(" ", "").replace("-", "")
            )
            if new_phone and not digits.isdigit():
                errors["phone"] = "Phone must contain digits only."
            elif new_phone != user.phone:
                user.phone = new_phone
                updated.append("phone")

        if "location" in request.data:
            new_location = str(request.data["location"]).strip()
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
            "user": UserSerializer(user).data,
        })

class StaffChangePasswordView(APIView):
   
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user

        if user.role and user.role.name == "customer":
            return Response(
                {"error": "Use the customer password endpoint."},
                status=status.HTTP_403_FORBIDDEN,
            )

        s = ChangePasswordSerializer(data=request.data)
        s.is_valid(raise_exception=True)

        if not user.check_password(s.validated_data["old_password"]):
            return Response(
                {"error": "Current password is incorrect."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user.set_password(s.validated_data["new_password"])
        user.must_change_password = False
        user.save(update_fields=["password", "must_change_password"])

        return Response({"message": "Password changed successfully."})

# ============================================================
# ADMIN EMAIL CHANGE (confirm via OLD email)
# ============================================================
class RequestEmailChangeView(APIView):
    permission_classes = [IsAuthenticated]
    OTP_EXPIRY_MINUTES = 10

    def post(self, request):
        user = request.user

        if not user.role or user.role.name != "admin":
            return Response(
                {"error": "Only admins can change email."},
                status=status.HTTP_403_FORBIDDEN,
            )

        new_email = str(request.data.get("new_email", "")).strip().lower()

        if not new_email:
            return Response(
                {"errors": {"new_email": "New email is required."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from django.core.validators import validate_email
        from django.core.exceptions import ValidationError as DjangoValidationError
        try:
            validate_email(new_email)
        except DjangoValidationError:
            return Response(
                {"errors": {"new_email": "Enter a valid email address."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if new_email == user.email.lower():
            return Response(
                {"errors": {"new_email": "This is already your email."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if User.objects.filter(email__iexact=new_email).exclude(
            pk=user.pk
        ).exists():
            return Response(
                {"errors": {"new_email": "This email is already in use."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user.pending_email = new_email
        user.save(update_fields=["pending_email"])

        PasswordResetOTP.objects.filter(
            user=user, purpose="email_change", is_used=False
        ).update(is_used=True)

        code = f"{random.randint(0, 999999):06d}"
        PasswordResetOTP.objects.create(
            user=user,
            code=code,
            purpose="email_change",
            expires_at=timezone.now() + timedelta(
                minutes=self.OTP_EXPIRY_MINUTES
            ),
        )

        try:
            send_otp_email(
                user,
                code,
                self.OTP_EXPIRY_MINUTES,
                subject="Confirm your email change",
            )
        except OTPDeliveryError as e:
            logger.error(
                f"[EmailChange] delivery failed for {user.email}: "
                f"{e.code} {e.detail}"
            )
            user.pending_email = None
            user.save(update_fields=["pending_email"])
            return Response(
                {"error": e.user_msg, "code": e.code},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response({
            "message": (
                f"A confirmation code was sent to your current email "
                f"({_mask_email(user.email)})."
            ),
            "pending_email": _mask_email(new_email),
        })


class ConfirmEmailChangeView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user

        if not user.role or user.role.name != "admin":
            return Response(
                {"error": "Only admins can change email."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if not user.pending_email:
            return Response(
                {"error": "No pending email change. Start again."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        code = str(request.data.get("code", "")).strip()

        otp = PasswordResetOTP.objects.filter(
            user=user,
            code=code,
            purpose="email_change",
            is_used=False,
        ).order_by("-created_at").first()

        if not otp or not otp.is_valid():
            return Response(
                {"errors": {"code": "Invalid or expired code."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        otp.attempts += 1
        otp.save(update_fields=["attempts"])

        new_email = user.pending_email.lower()

        if User.objects.filter(email__iexact=new_email).exclude(
            pk=user.pk
        ).exists():
            user.pending_email = None
            user.save(update_fields=["pending_email"])
            return Response(
                {"errors": {"new_email": "This email is now in use."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user.email = new_email
        user.pending_email = None
        user.save(update_fields=["email", "pending_email"])

        otp.is_used = True
        otp.save(update_fields=["is_used"])

        Notification.objects.create(
            user=user,
            notification_type="account",
            title="Email changed",
            message=f"Your account email was changed to {new_email}.",
            metadata={"event": "admin_email_changed"},
        )

        return Response({
            "message": "Email updated. You can now log in with the new address.",
            "user": UserSerializer(user).data,
        })


def _mask_email(email: str) -> str:
    try:
        local, domain = email.split("@", 1)
        if len(local) <= 2:
            masked = local[0] + "*"
        else:
            masked = local[0] + "*" * (len(local) - 2) + local[-1]
        return f"{masked}@{domain}"
    except Exception:
        return email

class AIChatbotView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        user_message = request.data.get("message", "").strip()
        if not user_message:
            return Response({"error": "Message is required."}, status=400)

        user = request.user if request.user.is_authenticated else None
        
        recent_orders = []
        if user:
            orders = Order.objects.filter(user=user).order_by("-created_at")[:3]
            recent_orders = [{"id": str(o.id), "status": o.status} for o in orders]

        payload = {
            "message": user_message,
            "user_id": str(user.id) if user else None,
            "recent_orders": recent_orders
        }

        ai_engine_url = os.getenv("AI_ENGINE_URL", "http://localhost:8001")

        try:
            response = requests.post(f"{ai_engine_url}/api/v1/chat", json=payload, timeout=15)
            response.raise_for_status()
            ai_reply = response.json().get("reply", "")
        except requests.RequestException as e:
            print(f"[Django AI Error] {e}")
            return Response({"reply": "I'm having trouble connecting right now. Try again later."})

        if ai_reply.startswith("[SEARCH:"):
            raw_command = ai_reply.replace("[SEARCH:", "").replace("]", "")
            
            is_amharic_request = raw_command.endswith("|AM")
            if is_amharic_request:
                raw_command = raw_command.replace("|AM", "")
            
            parts = raw_command.split(":", 1) 
            intent = parts[0]
            query = parts[1] if len(parts) > 1 else ""

            if not query:
                return Response({"reply": "Which specific product are you asking about?"})

            products = Product.objects.filter(name__icontains=query, is_active=True)[:3]
            
            if not products:
                final_reply = f"Sorry, I couldn't find any products matching '{query}'."
            else:
                if intent == "check_stock_price":
                    final_reply = f"Here is the availability for '{query}':\n"
                    for p in products:
                        total_stock = p.images.aggregate(total=Sum('stock'))['total'] or 0
                        if hasattr(p, 'inventory') and p.inventory:
                            total_stock += p.inventory.stock
                        status = "In Stock" if total_stock > 0 else "Out of Stock"
                        final_reply += f"- **{p.name}**: {p.current_price} ETB ({status})\n"

                elif intent == "check_quantity":
                    final_reply = f"Here is the quantity for '{query}':\n"
                    for p in products:
                        total_stock = p.images.aggregate(total=Sum('stock'))['total'] or 0
                        if hasattr(p, 'inventory') and p.inventory:
                            total_stock += p.inventory.stock
                        final_reply += f"- **{p.name}**: We currently have {total_stock} units available.\n"

                elif intent == "check_warranty":
                    final_reply = f"Here is the warranty information for '{query}':\n"
                    for p in products:
                        if p.category and p.category.slug == "electronics":
                            final_reply += f"- **{p.name}**: 1 week (7 days) warranty.\n"
                        else:
                            final_reply += f"- **{p.name}**: 24 hours warranty.\n"
                else:
                    final_reply = "I found the product, but I'm not sure how to format the response."

            if is_amharic_request:
                try:
                    trans_res = requests.post(
                        f"{ai_engine_url}/api/v1/translate", 
                        json={"text": final_reply, "target": "am"}, 
                        timeout=10
                    )
                    if trans_res.ok:
                        final_reply = trans_res.json().get("translated_text", final_reply)
                except requests.RequestException as e:
                    print(f"[Django Trans API Error] {e}")

            return Response({"reply": final_reply})

        return Response({"reply": ai_reply})