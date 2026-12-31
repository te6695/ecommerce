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
import re
from django.core.cache import cache
from .models import TelegramSettings
from accounts.telegram_utils import notify_user_telegram
from accounts.telegram_utils import (
    send_message, tg_call, is_admin_chat, forward_message,
)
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
# BLOCK / MAINTENANCE RESPONSE HELPERS
# ============================================================
def blocked_response(reason="", support_email="", email="", status_code=403):
    """Case A: a specific account is blocked. User may appeal."""
    return Response(
        {
            "error": "Your account has been blocked.",
            "block_type": "account_blocked",
            "blocked": True,
            "block_reason": reason or "",
            "support_email": support_email or "",
            "email": email or "",
        },
        status=status_code,
    )


def maintenance_response(sys_settings, status_code=403):
    """Case B: global login/signup disabled. No appeal, just wait."""
    reason = sys_settings.block_reason or "System is under maintenance."
    return Response(
        {
            "error": reason,
            "block_type": "maintenance",
            "maintenance": True,
            "block_reason": reason,
            "schedule": (
                sys_settings.maintenance_scheduled_at.isoformat()
                if sys_settings.maintenance_scheduled_at else None
            ),
            "support_email": sys_settings.support_email or "",
        },
        status=status_code,
    )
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
        sys_settings = SystemSettings.load()
        if not sys_settings.system_signup_enabled or not sys_settings.allow_customer_signup:
            return maintenance_response(sys_settings)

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
            metadata={"event": "customer_registered"},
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
        sys_settings = SystemSettings.load()

        if not sys_settings.system_signup_enabled and not request.user.is_profile_complete:
            is_admin = request.user.is_superuser or (
                request.user.role and request.user.role.name == "admin"
            )
            if not is_admin:
                return maintenance_response(sys_settings)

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
        portal = request.data.get("portal", "customer")  # "customer" | "staff"

        CUSTOMER_ROLES = {"customer"}
        STAFF_ROLES = {"admin", "store_manager", "order_manager", "staff"}

        # Load settings once, up front (fixes the UnboundLocalError below)
        sys_settings = SystemSettings.load()

        user = authenticate(request, email=email, password=password)
        if not user:
            try:
                target_user = User.objects.get(email__iexact=email)
                is_admin = target_user.is_superuser or (
                    target_user.role and target_user.role.name == "admin"
                )

                if not is_admin:
                    if target_user.last_failed_login and (
                        timezone.now() - target_user.last_failed_login
                    ) > timedelta(hours=1):
                        target_user.failed_login_attempts = 0

                    target_user.failed_login_attempts += 1
                    target_user.last_failed_login = timezone.now()

                    # Auto-block after 5 attempts -> Case A
                    if target_user.failed_login_attempts >= 5:
                        target_user.is_blocked = True
                        target_user.block_reason = (
                            "Auto-blocked due to 5 consecutive failed login attempts."
                        )
                        target_user.blocked_at = timezone.now()
                        target_user.save()
                        return blocked_response(
                            reason=target_user.block_reason,
                            support_email=sys_settings.support_email,
                            email=target_user.email,
                        )

                    target_user.save()
                    attempts_left = max(0, 5 - target_user.failed_login_attempts)
                    return Response(
                        {
                            "error": (
                                f"Invalid credentials. You have "
                                f"{attempts_left} attempts remaining."
                            ),
                            "attempts_left": attempts_left,
                        },
                        status=status.HTTP_401_UNAUTHORIZED,
                    )
            except User.DoesNotExist:
                pass

            return error("Invalid credentials", status.HTTP_401_UNAUTHORIZED)

        # --- PORTAL ENFORCEMENT -------------------------------------------
        role_name = user.role.name if user.role else None

        if portal == "customer" and role_name not in CUSTOMER_ROLES:
            return Response(
                {
                    "error": (
                        "This is a staff account. "
                        "Please use the management portal."
                    )
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        if portal == "staff" and role_name not in STAFF_ROLES:
            return Response(
                {"error": "Customers cannot access the management portal."},
                status=status.HTTP_403_FORBIDDEN,
            )
        # ------------------------------------------------------------------

        # Admin bypass
        is_admin = user.is_superuser or (
            user.role and user.role.name == "admin"
        )

        if not is_admin:
            # Case B: global maintenance
            if not sys_settings.system_login_enabled:
                return maintenance_response(sys_settings)

        # Case A: account-level guards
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

        if user.is_blocked and not is_admin:
            return blocked_response(
                reason=user.block_reason or "",
                support_email=sys_settings.support_email,
                email=user.email,
            )

        # 2FA
        if user.two_factor_enabled:
            return Response({"requires_2fa": True, "email": user.email})

        # Success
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
        portal = request.data.get("portal", "customer")  # "customer" | "staff"

        CUSTOMER_ROLES = {"customer"}
        STAFF_ROLES = {"admin", "store_manager", "order_manager", "staff"}

        if not email or not code:
            return Response(
                {"error": "Email and code are required."}, status=400
            )

        try:
            user = User.objects.get(email__iexact=email)
        except User.DoesNotExist:
            return Response({"error": "User not found."}, status=404)

        # --- PORTAL ENFORCEMENT -------------------------------------------
        role_name = user.role.name if user.role else None

        if portal == "customer" and role_name not in CUSTOMER_ROLES:
            return Response(
                {
                    "error": (
                        "This is a staff account. "
                        "Please use the management portal."
                    )
                },
                status=403,
            )

        if portal == "staff" and role_name not in STAFF_ROLES:
            return Response(
                {"error": "Customers cannot access the management portal."},
                status=403,
            )
        # ------------------------------------------------------------------

        if not user.is_active:
            return Response({"error": "Account deactivated."}, status=403)

        if user.is_blocked:
            return blocked_response(
                reason=user.block_reason or "",
                support_email=SystemSettings.load().support_email,
                email=user.email,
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
        user.failed_login_attempts = 0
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

        if not email:
            return error("No email in Google token.")

        customer_role = get_customer_role()
        user = User.objects.filter(email__iexact=email).first()

        sys_settings = SystemSettings.load()
        is_admin = user and (
            user.is_superuser or (user.role and user.role.name == "admin")
        )

        # New user -> signup gate (Case B)
        if user is None:
            if not sys_settings.system_signup_enabled or not sys_settings.allow_customer_signup:
                return maintenance_response(sys_settings)
        else:
            # Existing user -> login gate (Case B)
            if not is_admin and not sys_settings.system_login_enabled:
                return maintenance_response(sys_settings)

            if not user.is_google_user:
                user.is_google_user = True
                user.google_id = google_id
                user.save(update_fields=["is_google_user", "google_id"])

            if not user.is_email_verified:
                user.is_email_verified = True
                user.save(update_fields=["is_email_verified"])

            if not user.is_active:
                return error("Account deactivated", status.HTTP_403_FORBIDDEN)

            # Case A
            if user.is_blocked:
                return blocked_response(
                    reason=user.block_reason or "",
                    support_email=sys_settings.support_email,
                    email=user.email,
                )

        # 2FA check (must match password login)
        if user and user.two_factor_enabled:
            return Response({"requires_2fa": True, "email": user.email})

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

        # Admin accounts are never blockable
        if target.is_superuser or (target.role and target.role.name == "admin"):
            return error(
                "Admin accounts cannot be blocked.",
                status.HTTP_403_FORBIDDEN,
            )

        # Allow customer, store_manager, order_manager, staff
        allowed_roles = {"customer", "store_manager", "order_manager", "staff"}
        target_role = target.role.name if target.role else None
        if target_role not in allowed_roles:
            return error(
                "This account cannot be blocked.",
                status.HTTP_403_FORBIDDEN,
            )

        s = BlockCustomerSerializer(data=request.data)
        s.is_valid(raise_exception=True)

        target.is_blocked = s.validated_data["is_blocked"]
        target.block_reason = s.validated_data.get("block_reason", "")
        target.blocked_at = timezone.now() if target.is_blocked else None

        # Reset failed-login counters when admin blocks/unblocks,
        # otherwise a manager auto-blocked at 5 attempts stays locked
        # even after unblock.
        target.failed_login_attempts = 0
        target.last_failed_login = None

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
        if not user:
            return Response(
                {"message": "Appeal submitted. Our admin will review it shortly."},
                status=201,
            )

        # Only accounts that are actually blocked may appeal.
        if not user.is_blocked:
            return Response(
                {
                    "error": (
                        "This account is not blocked. Appeals are only for "
                        "blocked accounts."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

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

TELEGRAM_WIDGET_FIELDS = {"id", "first_name", "last_name", "username", "photo_url", "auth_date"}
TELEGRAM_LINK_TTL_MINUTES = 15


def _verify_telegram_hash(data: dict, bot_token: str):
    """
    Verify Telegram Login Widget payload.
    Returns (clean_fields, None) on success or (None, error_message) on failure.
    """
    if not bot_token:
        return None, "Telegram not configured."

    received_hash = data.pop("hash", None)
    if not received_hash:
        return None, "Missing hash."

    clean = {
        k: v for k, v in data.items()
        if k in TELEGRAM_WIDGET_FIELDS and v not in (None, "")
    }
    data_check_string = "\n".join(f"{k}={v}" for k, v in sorted(clean.items()))
    secret_key = hashlib.sha256(bot_token.encode()).digest()
    calculated = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()

    if calculated != received_hash:
        return None, "Invalid Telegram data."

    try:
        auth_date = int(clean.get("auth_date", 0))
        if abs(timezone.now().timestamp() - auth_date) > 300:
            return None, "Telegram login expired."
    except (TypeError, ValueError):
        return None, "Invalid auth_date."

    return clean, None


# ─────────────────────────────────────────────────────────────────────────────
# Link generation (customer only, 15-min expiry, rotates stale codes)
# ─────────────────────────────────────────────────────────────────────────────
class GenerateTelegramLinkView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user

        if not user.role or user.role.name != "customer":
            return Response(
                {"error": "Telegram linking is only available for customers."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if not TelegramSettings.load().login_enabled:
            return Response(
                {"error": "Telegram features are temporarily disabled."},
                status=status.HTTP_403_FORBIDDEN,
            )

        code = user.telegram_link_code
        expires = getattr(user, "telegram_link_code_expires_at", None)
        if not code or not expires or expires < timezone.now():
            user.telegram_link_code = secrets.token_hex(8)
            user.telegram_link_code_expires_at = timezone.now() + timedelta(minutes=TELEGRAM_LINK_TTL_MINUTES)
            user.save(update_fields=["telegram_link_code", "telegram_link_code_expires_at"])
            code = user.telegram_link_code

        link = f"https://t.me/dbuis_bot?start={code}"
        return Response({"link": link, "expires_in_minutes": TELEGRAM_LINK_TTL_MINUTES})


# ─────────────────────────────────────────────────────────────────────────────
# Unlink
# ─────────────────────────────────────────────────────────────────────────────
class UnlinkTelegramView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user
        user.telegram_chat_id = None
        user.telegram_link_code = None
        user.telegram_link_code_expires_at = None
        user.save(update_fields=[
            "telegram_chat_id", "telegram_link_code", "telegram_link_code_expires_at",
        ])
        return Response({"message": "Telegram disconnected."})


# ─────────────────────────────────────────────────────────────────────────────
# Webhook — full bot behavior
# ─────────────────────────────────────────────────────────────────────────────
class TelegramWebhookView(APIView):
    permission_classes = []
    authentication_classes = []

    def post(self, request):
        secret = getattr(settings, "TELEGRAM_WEBHOOK_SECRET", "")
        if secret and request.headers.get("X-Telegram-Bot-Api-Secret-Token") != secret:
            return Response({"ok": False}, status=403)

        data = request.data
        if "callback_query" in data:
            return self._on_callback(data["callback_query"])
        if "message" in data:
            return self._on_message(data["message"])
        if "my_chat_member" in data:
            return self._on_my_chat_member(data["my_chat_member"])
        return Response({"ok": True})

    # ── my_chat_member: clean up when bot is blocked/removed ──────────────
    def _on_my_chat_member(self, evt):
        new_status = (evt.get("new_chat_member") or {}).get("status")
        chat_id = (evt.get("chat") or {}).get("id")
        if new_status in ("kicked", "left") and chat_id is not None:
            User.objects.filter(telegram_chat_id=str(chat_id)).update(
                telegram_chat_id=None, telegram_link_code=None,
                telegram_link_code_expires_at=None,
            )
        return Response({"ok": True})

    # ── messages ──────────────────────────────────────────────────────────
    
    def _on_message(self, message):
        chat_id = message["chat"]["id"]
        sender_id = (message.get("from") or {}).get("id")
        text = (message.get("text") or "").strip()

        logger.warning("TG_CHAT_ID=%s SENDER_ID=%s TEXT=%s", chat_id, sender_id, text)

        # Strip @botname suffix in group chats (/help@dbuis_bot -> /help)
        if text.startswith("/") and "@" in text.split()[0]:
            parts = text.split(" ", 1)
            parts[0] = parts[0].split("@")[0]
            text = " ".join(parts)

        # Admin replying to a forwarded support message in the group
        if is_admin_chat(sender_id) and message.get("reply_to_message"):
            return self._admin_reply_to_customer(message)

        if text.startswith("/start"):
            return self._handle_start(chat_id, text)

        user = User.objects.filter(telegram_chat_id=str(chat_id)).first()

        if is_admin_chat(sender_id) and text.startswith("/"):
            return self._handle_admin_command(chat_id, text)

        if text == "/id":
            send_message(chat_id, f"Chat ID: `{chat_id}`")
            return Response({"ok": True})

        if text == "/status" and user:
            return self._customer_order_status(chat_id, user)

        if text == "/help":
            send_message(
                chat_id,
                "*Commands*\n"
                "/status – recent orders\n"
                "/help – this menu\n"
                "/support <message> – contact a human\n"
                "/mute – stop order notifications\n"
                "/unmute – resume order notifications",
            )
            return Response({"ok": True})

        if text == "/mute" and user:
            user.telegram_notifications_enabled = False
            user.save(update_fields=["telegram_notifications_enabled"])
            send_message(chat_id, "🔕 Notifications muted. Use /unmute to resume.")
            return Response({"ok": True})

        if text == "/unmute" and user:
            user.telegram_notifications_enabled = True
            user.save(update_fields=["telegram_notifications_enabled"])
            send_message(chat_id, "🔔 Notifications resumed.")
            return Response({"ok": True})

        if text.startswith("/support") and user:
            return self._forward_support(chat_id, user, text)

        if user and text:
            return self._ai_then_maybe_support(chat_id, user, text)

        send_message(chat_id, "Link your account on the website first, or type /help.")
        return Response({"ok": True})
    # ── /start <code> ─────────────────────────────────────────────────────
    def _handle_start(self, chat_id, text):
        parts = text.split(" ", 1)
        if len(parts) == 1:
            send_message(chat_id, "Welcome! To link your account, go to the website → Settings → Connect Telegram.")
            return Response({"ok": True})

        if not TelegramSettings.load().login_enabled:
            send_message(chat_id, "⚠️ Telegram linking is temporarily disabled.")
            return Response({"ok": True})

        code = parts[1].strip()
        user = User.objects.filter(telegram_link_code=code).first()
        if not user:
            send_message(chat_id, "❌ Invalid or expired code. Generate a new one on the website.")
            return Response({"ok": True})

        expires = getattr(user, "telegram_link_code_expires_at", None)
        if expires and expires < timezone.now():
            send_message(chat_id, "❌ This link has expired. Generate a new one on the website.")
            return Response({"ok": True})

        if not user.role or user.role.name != "customer":
            send_message(chat_id, "⛔ Telegram is only available to customer accounts.")
            return Response({"ok": True})

        User.objects.filter(telegram_chat_id=str(chat_id)).exclude(pk=user.pk).update(
            telegram_chat_id=None,
            telegram_link_code=None,
            telegram_link_code_expires_at=None,
        )

        user.telegram_chat_id = str(chat_id)
        user.telegram_link_code = None
        user.telegram_link_code_expires_at = None
        user.telegram_notifications_enabled = True
        user.save(update_fields=[
            "telegram_chat_id", "telegram_link_code",
            "telegram_link_code_expires_at", "telegram_notifications_enabled",
        ])
        send_message(chat_id, f"✅ Linked to *{user.email}*.\nUse /status or /help.")
        return Response({"ok": True})

    # ── /status with inline keyboard ──────────────────────────────────────
    def _customer_order_status(self, chat_id, user):
        orders = user.orders.order_by("-created_at")[:3]
        if not orders:
            send_message(chat_id, "You have no orders yet.")
            return Response({"ok": True})

        status_emoji = {
            "pending": "🕐", "paid": "💰", "shipped": "🚚",
            "delivered": "✅", "cancelled": "❌",
        }
        lines, keyboard = [], []
        for o in orders:
            short = str(o.id)[:8].upper()
            emoji = status_emoji.get(o.status, "•")
            lines.append(f"{emoji} #{short} — *{o.status}* — {o.total_amount} ETB")
            keyboard.append([
                {"text": f"Track #{short}", "callback_data": f"track:{o.id}"},
                {"text": "Support", "callback_data": f"support:{o.id}"},
            ])

        send_message(
            chat_id,
            "*Recent orders*\n\n" + "\n".join(lines),
            reply_markup={"inline_keyboard": keyboard},
        )
        return Response({"ok": True})

    # ── /support ──────────────────────────────────────────────────────────
    def _forward_support(self, chat_id, user, text):
        if not user.role or user.role.name != "customer":
            send_message(chat_id, "⛔ Telegram support is for customer accounts only.")
            return Response({"ok": True})

        if not TelegramSettings.load().support_enabled:
            send_message(chat_id, "⚠️ Support is temporarily disabled. Please email us instead.")
            return Response({"ok": True})

        body = text.replace("/support", "", 1).strip()
        if not body:
            send_message(
                chat_id,
                "Usage: `/support <your message>`\nExample: `/support My order #A1B2C3 is delayed`",
            )
            return Response({"ok": True})

        res = send_message(
            settings.TELEGRAM_SUPPORT_GROUP_ID,
            f"🆘 *Support request*\n"
            f"Customer: {user.email}\n"
            f"Chat ID: `{chat_id}`\n\n{body}",
        )
        if res and res.get("ok"):
            msg_id = res.get("result", {}).get("message_id")
            if msg_id:
                cache.set(f"tg_support_reply:{msg_id}", chat_id, 60 * 60 * 24)

        send_message(chat_id, "📨 Sent to support. A manager will reply here shortly.")
        return Response({"ok": True})

    # ── AI assist with human fallback ─────────────────────────────────────
    def _ai_then_maybe_support(self, chat_id, user, text):
        import os, requests as rq

        if not TelegramSettings.load().ai_assist_enabled:
            return self._forward_support(chat_id, user, f"/support {text}")

        url = os.getenv("AI_ENGINE_URL", "http://localhost:8001")
        try:
            r = rq.post(f"{url}/api/v1/chat", json={
                "message": text,
                "user_id": str(user.id),
                "recent_orders": [],
            }, timeout=15)
            reply = r.json().get("reply", "") if r.ok else ""
        except rq.RequestException:
            reply = ""

        if not reply:
            return self._forward_support(chat_id, user, f"/support {text}")

        send_message(chat_id, reply[:4000])
        return Response({"ok": True})

    # ── admin commands ────────────────────────────────────────────────────
    def _handle_admin_command(self, chat_id, text):
        cfg = TelegramSettings.load()
        cmd = text.split()[0].lower()

        if cmd == "/features":
            send_message(chat_id, (
                "*Feature toggles*\n"
                f"support: {'on' if cfg.support_enabled else 'off'}\n"
                f"notifications: {'on' if cfg.order_notifications_enabled else 'off'}\n"
                f"login: {'on' if cfg.login_enabled else 'off'}\n"
                f"ai: {'on' if cfg.ai_assist_enabled else 'off'}\n"
                f"broadcast: {'on' if cfg.broadcast_enabled else 'off'}"
            ))
            return Response({"ok": True})

        if cmd == "/toggle":
            parts = text.split()
            if len(parts) < 2:
                send_message(chat_id, "Usage: /toggle <support|notifications|login|ai|broadcast>")
                return Response({"ok": True})
            mapping = {
                "support": "support_enabled",
                "notifications": "order_notifications_enabled",
                "login": "login_enabled",
                "ai": "ai_assist_enabled",
                "broadcast": "broadcast_enabled",
            }
            attr = mapping.get(parts[1].lower())
            if not attr:
                send_message(chat_id, "Unknown feature.")
                return Response({"ok": True})
            setattr(cfg, attr, not getattr(cfg, attr))
            cfg.save()
            send_message(chat_id, f"🔁 *{parts[1].lower()}* → *{'on' if getattr(cfg, attr) else 'off'}*")
            return Response({"ok": True})

        if cmd == "/broadcast":
            if not cfg.broadcast_enabled:
                send_message(chat_id, "⚠️ Broadcast is disabled. Use `/toggle broadcast` first.")
                return Response({"ok": True})

            body = text.replace("/broadcast", "", 1).strip()
            if not body:
                send_message(chat_id, "Usage: `/broadcast <message>`")
                return Response({"ok": True})

            users = User.objects.filter(
                role__name="customer",
                telegram_chat_id__isnull=False,
                telegram_notifications_enabled=True,
            ).exclude(telegram_chat_id="")

            import time
            sent = failed = 0
            for u in users.iterator(chunk_size=200):
                ok = send_message(u.telegram_chat_id, f"📢 *Announcement*\n\n{body}")
                if ok:
                    sent += 1
                else:
                    failed += 1
                time.sleep(0.05)

            send_message(chat_id, f"✅ Broadcast complete.\nSent: *{sent}*\nFailed: *{failed}*")
            return Response({"ok": True})

        send_message(chat_id, "Admin commands:\n/features\n/toggle <name>\n/broadcast <message>")
        return Response({"ok": True})

    # ── admin reply routing ───────────────────────────────────────────────
    def _admin_reply_to_customer(self, message):
        reply_to = message["reply_to_message"]
        reply_id = reply_to.get("message_id")
        customer_chat_id = cache.get(f"tg_support_reply:{reply_id}")

        if not customer_chat_id:
            m = re.search(r"`(-?\d+)`", reply_to.get("text", "") or "")
            if not m:
                send_message(message["chat"]["id"], "❌ Cannot determine customer chat ID.")
                return Response({"ok": True})
            customer_chat_id = m.group(1)

        reply_body = message.get("text", "").strip()
        if reply_body:
            send_message(customer_chat_id, f"💬 *Support reply:*\n{reply_body}")
            send_message(message["chat"]["id"], "✅ Delivered to customer.")
        return Response({"ok": True})

    # ── callback queries (inline buttons) ─────────────────────────────────
    def _on_callback(self, cb):
        tg_call("answerCallbackQuery", {"callback_query_id": cb["id"]})

        chat_id = cb["message"]["chat"]["id"]
        data = (cb.get("data") or "").strip()
        user = User.objects.filter(telegram_chat_id=str(chat_id)).first()
        if not user or not data:
            return Response({"ok": True})

        if data.startswith("track:"):
            order_id = data.split(":", 1)[1]
            order = user.orders.filter(id=order_id).first()
            if not order:
                send_message(chat_id, "Order not found.")
                return Response({"ok": True})

            status_emoji = {
                "pending": "🕐", "paid": "💰", "shipped": "🚚",
                "delivered": "✅", "cancelled": "❌",
            }
            emoji = status_emoji.get(order.status, "•")
            send_message(
                chat_id,
                f"*Order #{str(order.id)[:8].upper()}*\n"
                f"Status: {emoji} *{order.status}*\n"
                f"Total: {order.total_amount} ETB\n"
                f"Created: {order.created_at:%b %d, %Y}",
            )
            return Response({"ok": True})

        if data.startswith("support:"):
            order_id = data.split(":", 1)[1]
            order = user.orders.filter(id=order_id).first()
            if order:
                send_message(
                    chat_id,
                    f"To contact support about order #{str(order.id)[:8].upper()}, "
                    f"send:\n`/support Question about order #{str(order.id)[:8].upper()}`",
                )
            return Response({"ok": True})

        return Response({"ok": True})


# ─────────────────────────────────────────────────────────────────────────────
# Widget login (POST — desktop, data-onauth)
# ─────────────────────────────────────────────────────────────────────────────
class TelegramLoginWidgetView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        if not TelegramSettings.load().login_enabled:
            return Response(
                {"error": "Telegram login is temporarily disabled."},
                status=status.HTTP_403_FORBIDDEN,
            )

        bot_token = getattr(settings, "TELEGRAM_BOT_TOKEN", "").strip()
        data = request.data.copy()
        data.pop("portal", None)  # unsigned extra from old frontend

        clean, error = _verify_telegram_hash(data, bot_token)
        if error:
            return Response({"error": error}, status=400)

        telegram_id = str(clean.get("id", ""))
        first_name = clean.get("first_name", "")
        phone_number = clean.get("phone_number", "")

        sys_settings = SystemSettings.load()
        user = User.objects.filter(telegram_chat_id=telegram_id).first()

        if user and (not user.role or user.role.name != "customer"):
            return Response(
                {"error": "Admins and managers cannot log in via Telegram."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if not user:
            if not sys_settings.system_signup_enabled or not sys_settings.allow_customer_signup:
                return maintenance_response(sys_settings)

            email_placeholder = f"tg_{telegram_id}@telegram.local"
            user = User.objects.filter(email=email_placeholder).first()
            if user and (not user.role or user.role.name != "customer"):
                return Response(
                    {"error": "This Telegram account is already linked to a staff account."},
                    status=status.HTTP_403_FORBIDDEN,
                )

            if not user:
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
            if not sys_settings.system_login_enabled:
                return maintenance_response(sys_settings)
            if phone_number and not user.phone:
                user.phone = phone_number
                user.save(update_fields=["phone"])

        if user.is_blocked:
            return blocked_response(
                reason=user.block_reason or "",
                support_email=sys_settings.support_email,
                email=user.email,
            )
        if not user.is_active:
            return Response({"error": "Account deactivated."}, status=403)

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


# ─────────────────────────────────────────────────────────────────────────────
# Widget redirect callback (GET — mobile, data-auth-url)
# ─────────────────────────────────────────────────────────────────────────────
class TelegramWidgetCallbackView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        frontend = getattr(settings, "FRONTEND_URL", "http://localhost:5173").rstrip("/")

        def fail(msg):
            return redirect(f"{frontend}/auth/telegram/callback?{urlencode({'error': msg})}")

        if not TelegramSettings.load().login_enabled:
            return fail("Telegram login is temporarily disabled.")

        bot_token = getattr(settings, "TELEGRAM_BOT_TOKEN", "").strip()
        data = request.query_params.dict()
        data.pop("portal", None)

        clean, error = _verify_telegram_hash(data, bot_token)
        if error:
            return fail(error)

        telegram_id = str(clean.get("id", ""))
        first_name = clean.get("first_name", "")
        phone_number = clean.get("phone_number", "")

        sys_settings = SystemSettings.load()
        user = User.objects.filter(telegram_chat_id=telegram_id).first()

        if user and (not user.role or user.role.name != "customer"):
            return fail("Staff accounts must sign in at the management portal.")

        if not user:
            if not sys_settings.system_signup_enabled or not sys_settings.allow_customer_signup:
                return fail("Signups are currently disabled.")

            email_placeholder = f"tg_{telegram_id}@telegram.local"
            user = User.objects.filter(email=email_placeholder).first()
            if user and (not user.role or user.role.name != "customer"):
                return fail("This Telegram account is already linked to a staff account.")

            if not user:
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
            if not sys_settings.system_login_enabled:
                return fail("Login is currently disabled.")
            if phone_number and not user.phone:
                user.phone = phone_number
                user.save(update_fields=["phone"])

        if user.is_blocked:
            return redirect(f"{frontend}/blocked?{urlencode({'reason': user.block_reason or '', 'email': user.email})}")
        if not user.is_active:
            return fail("Account deactivated.")
        if user.two_factor_enabled:
            return redirect(f"{frontend}/login?{urlencode({'tg_2fa': '1', 'email': user.email})}")

        user.last_login = timezone.now()
        user.failed_login_attempts = 0
        user.save(update_fields=["last_login", "failed_login_attempts"])

        tokens = issue_tokens(user)
        params = urlencode({
            "access": tokens["access"],
            "refresh": tokens["refresh"],
            "next": "/dashboard" if user.is_profile_complete else "/complete-profile",
        })
        return redirect(f"{frontend}/auth/telegram/callback#{params}")


# ─────────────────────────────────────────────────────────────────────────────
# Code-based login — request + verify (both gated by login_enabled)
# ─────────────────────────────────────────────────────────────────────────────
class TelegramRequestLoginCodeView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        if not TelegramSettings.load().login_enabled:
            return Response(
                {"error": "Telegram login is temporarily disabled."},
                status=status.HTTP_403_FORBIDDEN,
            )

        email = (request.data.get("email") or "").lower().strip()
        if not email:
            return Response({"error": "Email is required."}, status=400)

        user = User.objects.filter(email__iexact=email, is_active=True).first()
        generic = {"message": "If this customer account is linked to Telegram, a code has been sent."}

        if not user:
            return Response(generic)

        if not user.role or user.role.name != "customer":
            return Response(
                {"error": "Admins and managers cannot log in via Telegram."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if not user.telegram_chat_id:
            return Response(
                {"error": "This account is not linked to Telegram yet. Link it from Settings."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if user.is_blocked:
            return blocked_response(
                reason=user.block_reason or "",
                support_email=SystemSettings.load().support_email,
                email=user.email,
            )

        PasswordResetOTP.objects.filter(
            user=user, purpose="telegram_login", is_used=False
        ).update(is_used=True)

        import random
        code = f"{random.randint(0, 999999):06d}"
        PasswordResetOTP.objects.create(
            user=user,
            code=code,
            purpose="telegram_login",
            expires_at=timezone.now() + timedelta(minutes=5),
        )

        send_message(user.telegram_chat_id, f"🔐 Login code: *{code}*\nExpires in 5 minutes.")
        return Response(generic)


class TelegramVerifyLoginCodeView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        if not TelegramSettings.load().login_enabled:
            return Response(
                {"error": "Telegram login is temporarily disabled."},
                status=status.HTTP_403_FORBIDDEN,
            )

        email = (request.data.get("email") or "").lower().strip()
        code = (request.data.get("code") or "").strip()

        if not email or not code:
            return Response({"error": "Email and code are required."}, status=400)

        user = User.objects.filter(email__iexact=email, is_active=True).first()
        if not user:
            return Response({"error": "Invalid or expired code."}, status=400)

        if not user.role or user.role.name != "customer":
            return Response(
                {"error": "Admins and managers cannot log in via Telegram."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if user.is_blocked:
            return blocked_response(
                reason=user.block_reason or "",
                support_email=SystemSettings.load().support_email,
                email=user.email,
            )

        otp = PasswordResetOTP.objects.filter(
            user=user, code=code, purpose="telegram_login", is_used=False
        ).order_by("-created_at").first()

        if not otp or not otp.is_valid():
            return Response({"error": "Invalid or expired code."}, status=400)

        otp.is_used = True
        otp.save(update_fields=["is_used"])

        user.last_login = timezone.now()
        user.failed_login_attempts = 0
        user.save(update_fields=["last_login", "failed_login_attempts"])

        if user.two_factor_enabled:
            return Response({"requires_2fa": True, "email": user.email})

        return Response({
            "user": UserSerializer(user).data,
            "tokens": issue_tokens(user),
            "must_change_password": user.must_change_password,
        })


# ─────────────────────────────────────────────────────────────────────────────
# Feature toggles (admin UI)
# ─────────────────────────────────────────────────────────────────────────────
class TelegramFeatureToggleView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    FIELDS = (
        "support_enabled",
        "order_notifications_enabled",
        "login_enabled",
        "ai_assist_enabled",
        "broadcast_enabled",
    )

    def get(self, request):
        cfg = TelegramSettings.load()
        return Response({f: getattr(cfg, f) for f in self.FIELDS})

    def patch(self, request):
        cfg = TelegramSettings.load()
        for k, v in request.data.items():
            if k in self.FIELDS and isinstance(v, bool):
                setattr(cfg, k, v)
        cfg.save()
        return self.get(request)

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
        conversation_history = request.data.get("conversation_history", [])

        if not isinstance(conversation_history, list):
            conversation_history = []

        # Accept only valid, recent user/assistant messages.
        conversation_history = [
            {
                "role": item["role"],
                "content": item["content"][:1000],
            }
            for item in conversation_history[-8:]
            if (
                isinstance(item, dict)
                and item.get("role") in ("user", "assistant")
                and isinstance(item.get("content"), str)
                and item["content"].strip()
            )
        ]
        if not user_message:
            return Response({"error": "Message is required."}, status=400)

        user = request.user if request.user.is_authenticated else None

        recent_orders = []
        is_blocked = False
        block_reason = ""
        blocked_at = None

        if user:
            orders = Order.objects.filter(user=user).order_by("-created_at")[:3]
            recent_orders = [{"id": str(o.id), "status": o.status} for o in orders]
            is_blocked = getattr(user, "is_blocked", False)
            block_reason = getattr(user, "block_reason", "") or ""
            blocked_at = user.blocked_at.isoformat() if getattr(user, "blocked_at", None) else None

        payload = {
            "message": user_message,
            "user_id": str(user.id) if user else None,
            "recent_orders": recent_orders,
            "is_blocked": is_blocked,
            "block_reason": block_reason,
            "blocked_at": blocked_at,
            "conversation_history": request.data.get(
                "conversation_history", []
            ),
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
                        total_stock = p.images.aggregate(total=Sum("stock"))["total"] or 0
                        if hasattr(p, "inventory") and p.inventory:
                            total_stock += p.inventory.stock
                        status = "In Stock" if total_stock > 0 else "Out of Stock"
                        final_reply += f"- **{p.name}**: {p.current_price} ETB ({status})\n"

                elif intent == "check_quantity":
                    final_reply = f"Here is the quantity for '{query}':\n"
                    for p in products:
                        total_stock = p.images.aggregate(total=Sum("stock"))["total"] or 0
                        if hasattr(p, "inventory") and p.inventory:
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
                        timeout=10,
                    )
                    if trans_res.ok:
                        final_reply = trans_res.json().get("translated_text", final_reply)
                except requests.RequestException as e:
                    print(f"[Django Trans API Error] {e}")

            return Response({"reply": final_reply})

        return Response({"reply": ai_reply})