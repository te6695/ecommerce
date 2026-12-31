from rest_framework import serializers
from django.contrib.auth import get_user_model
from .models import AccountAppeal
from .models import Role, UserPermission, PermissionCatalog, AccountAppeal
from .models import PasswordResetOTP
from .email_utils import send_otp_email, OTPDeliveryError
from django.utils import timezone
from datetime import timedelta
import random
from django.core.mail import send_mail
from django.conf import settings
from .models import SystemSettings

User = get_user_model()

ADMIN_CREATABLE_ROLES = ["store_manager", "order_manager", "supplier"]



class SystemSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = SystemSettings
        fields = "__all__"
# ============================================================
# SIGNUP / PROFILE / LOGIN
# ============================================================

class CustomerSignupSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=6)

    OTP_EXPIRY_MINUTES = 10

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("Email already registered.")
        return value.lower()

    def create(self, validated_data):
        customer_role, _ = Role.objects.get_or_create(
            name="customer",
            defaults={
                "description": "Buys products online",
                "default_permissions": [
                    "browse_products", "place_order", "view_own_orders",
                    "cancel_own_order", "request_refund",
                    "view_recommendations",
                ],
                "is_system_role": True,
            },
        )
        user = User.objects.create_user(
            email=validated_data["email"],
            password=validated_data["password"],
            role=customer_role,
            is_profile_complete=False,
            is_email_verified=False,   # <-- gate
        )

        # Invalidate any old OTPs for this purpose
        PasswordResetOTP.objects.filter(
            user=user, purpose="email_verify", is_used=False
        ).update(is_used=True)

        code = f"{random.randint(0, 999999):06d}"
        PasswordResetOTP.objects.create(
            user=user,
            code=code,
            purpose="email_verify",
            expires_at=timezone.now() + timedelta(
                minutes=self.OTP_EXPIRY_MINUTES
            ),
        )

        try:
            send_otp_email(
                user, code,
                self.OTP_EXPIRY_MINUTES,
                subject="Verify your email",
            )
        except OTPDeliveryError as e:
            # Roll back user creation so they can retry with same email
            user.delete()
            raise serializers.ValidationError({"error": e.user_msg})

        return user

class ProfileCompleteSerializer(serializers.ModelSerializer):
    password = serializers.CharField(
        write_only=True, required=False, min_length=6, allow_blank=True
    )

    class Meta:
        model = User
        fields = ["full_name", "phone", "location", "password"]

    def validate(self, data):
        for f in ["full_name", "phone", "location"]:
            if not data.get(f):
                raise serializers.ValidationError({f: "Required."})

        user = self.instance
        # Require password if user has none (Telegram, Google, etc.)
        if user and not user.has_usable_password():
            if not data.get("password"):
                raise serializers.ValidationError({
                    "password": "Please set a password so you can also log in with email."
                })
        return data

    def update(self, instance, validated_data):
        password = validated_data.pop("password", None)
        for k, v in validated_data.items():
            setattr(instance, k, v)

        if password:
            instance.set_password(password)

        instance.is_profile_complete = True
        instance.save()
        return instance


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, min_length=6)


# ============================================================
# USER OUTPUT
# ============================================================
class UserSerializer(serializers.ModelSerializer):
    role = serializers.SerializerMethodField()
    effective_permissions = serializers.SerializerMethodField()
    role_default_permissions = serializers.SerializerMethodField()
    explicit_grants = serializers.SerializerMethodField()
    has_usable_password = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id", "email", "full_name", "phone", "location",
            "role", "is_profile_complete", "is_blocked", "block_reason",
            "must_change_password",
            "effective_permissions",
            "role_default_permissions",
            "explicit_grants",
            "is_google_user",
            "two_factor_enabled",
            "has_usable_password",
            "telegram_chat_id",
            "telegram_notifications_enabled",
        ]

    def get_has_usable_password(self, obj):
        return obj.has_usable_password()

    def get_role(self, obj):
        return obj.role.name if obj.role else None

    def get_effective_permissions(self, obj):
        return obj.get_effective_permissions()

    def get_role_default_permissions(self, obj):
        if not obj.role:
            return []
        return obj.role.default_permissions or []

    def get_explicit_grants(self, obj):
        defaults = set(obj.role.default_permissions or []) if obj.role else set()
        return [
            ov.permission_code
            for ov in obj.permission_overrides.all()
            if ov.granted and ov.permission_code not in defaults
        ]

# ============================================================
# ADMIN: CREATE MANAGER
# ============================================================
class CreateManagerSerializer(serializers.Serializer):
    email = serializers.EmailField()
    full_name = serializers.CharField(max_length=150)
    phone = serializers.CharField(max_length=20)
    role_name = serializers.ChoiceField(choices=ADMIN_CREATABLE_ROLES)
    temp_password = serializers.CharField(write_only=True, min_length=8)

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("Email already exists.")
        return value.lower()

    def validate_role_name(self, value):
        if value == "customer":
            raise serializers.ValidationError(
                "Customer accounts are created by self-registration only."
            )
        return value

    def create(self, validated_data):
        request = self.context["request"]
        role, _ = Role.objects.get_or_create(name=validated_data["role_name"])
        return User.objects.create_user(
            email=validated_data["email"],
            password=validated_data["temp_password"],
            full_name=validated_data["full_name"],
            phone=validated_data["phone"],
            role=role,
            is_profile_complete=True,
            must_change_password=True,
            created_by=request.user,
        )


# ============================================================
# ADMIN: PERMISSION OVERRIDES
# ============================================================
class PermissionCatalogSerializer(serializers.ModelSerializer):
    class Meta:
        model = PermissionCatalog
        fields = ["code", "label", "category", "description"]


class UserPermissionSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserPermission
        fields = ["id", "user", "permission_code", "granted", "note"]
        read_only_fields = ["id"]

    def validate(self, data):
        user = data["user"]
        code = data["permission_code"]

        if user.role and user.role.name == "customer":
            allowed = PermissionCatalog.objects.filter(
                code=code, category="customer"
            ).exists()
            if not allowed:
                raise serializers.ValidationError(
                    {"permission_code":
                        "Customers can only receive customer-level permissions."}
                )
        return data

    def create(self, validated_data):
        validated_data["granted_by"] = self.context["request"].user
        obj, _ = UserPermission.objects.update_or_create(
            user=validated_data["user"],
            permission_code=validated_data["permission_code"],
            defaults={
                "granted": validated_data.get("granted", True),
                "note": validated_data.get("note", ""),
                "granted_by": validated_data["granted_by"],
            },
        )
        return obj


class BlockCustomerSerializer(serializers.Serializer):
    is_blocked = serializers.BooleanField()
    block_reason = serializers.CharField(required=False, allow_blank=True)


class AccountAppealSerializer(serializers.ModelSerializer):
    user_email = serializers.EmailField(source="user.email", read_only=True)
    user_full_name = serializers.CharField(
        source="user.full_name", read_only=True
    )
    reviewed_by_email = serializers.EmailField(
        source="reviewed_by.email", read_only=True
    )
    document_url = serializers.SerializerMethodField()

    class Meta:
        model = AccountAppeal
        fields = [
            "id", "user_email", "user_full_name", "message", "document",
            "document_url", "status", "created_at", "reviewed_at",
            "reviewed_by_email", "review_note",
        ]

    def get_document_url(self, obj):
        if not obj.document:
            return None
        request = self.context.get("request")
        url = obj.document.url
        return request.build_absolute_uri(url) if request else url


class AppealReviewSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=["approve", "reject"])
    note = serializers.CharField(required=False, allow_blank=True)


# ============================================================
# PASSWORD SET / OTP RESET
# ============================================================
class SetPasswordSerializer(serializers.Serializer):
    password = serializers.CharField(write_only=True, min_length=6)
    confirm_password = serializers.CharField(write_only=True, min_length=6)

    def validate(self, data):
        if data["password"] != data["confirm_password"]:
            raise serializers.ValidationError(
                {"confirm_password": "Passwords do not match."}
            )
        return data


class RequestPasswordResetSerializer(serializers.Serializer):
    email = serializers.EmailField()

    def validate_email(self, value):
        return value.lower().strip()


class VerifyOTPSerializer(serializers.Serializer):
    email = serializers.EmailField()
    code = serializers.CharField(min_length=6, max_length=6)

    def validate(self, data):
        try:
            user = User.objects.get(email__iexact=data["email"])
        except User.DoesNotExist:
            raise serializers.ValidationError({"email": "No account with this email."})

        otp = PasswordResetOTP.objects.filter(
            user=user, code=data["code"], is_used=False
        ).order_by("-created_at").first()

        if not otp:
            raise serializers.ValidationError({"code": "Invalid OTP."})

        if not otp.is_valid():
            raise serializers.ValidationError(
                {"code": "OTP expired or too many attempts."}
            )

        otp.attempts += 1
        otp.save(update_fields=["attempts"])

        data["user"] = user
        data["otp"] = otp
        return data


class ResetPasswordWithOTPSerializer(serializers.Serializer):
    email = serializers.EmailField()
    code = serializers.CharField(min_length=6, max_length=6)
    new_password = serializers.CharField(write_only=True, min_length=6)

    def validate(self, data):
        try:
            user = User.objects.get(email__iexact=data["email"])
        except User.DoesNotExist:
            raise serializers.ValidationError({"email": "No account with this email."})

        otp = PasswordResetOTP.objects.filter(
            user=user, code=data["code"], is_used=False
        ).order_by("-created_at").first()

        if not otp or not otp.is_valid():
            raise serializers.ValidationError({"code": "Invalid or expired OTP."})

        data["user"] = user
        data["otp"] = otp
        return data
class VerifySignupOTPSerializer(serializers.Serializer):
    email = serializers.EmailField()
    code = serializers.CharField(min_length=6, max_length=6)

    def validate(self, data):
        try:
            user = User.objects.get(email__iexact=data["email"])
        except User.DoesNotExist:
            raise serializers.ValidationError(
                {"email": "No account with this email."}
            )

        if user.is_email_verified:
            raise serializers.ValidationError(
                {"email": "Email already verified. You can log in."}
            )

        otp = PasswordResetOTP.objects.filter(
            user=user,
            code=data["code"],
            purpose="email_verify",
            is_used=False,
        ).order_by("-created_at").first()

        if not otp:
            raise serializers.ValidationError({"code": "Invalid OTP."})

        if not otp.is_valid():
            raise serializers.ValidationError(
                {"code": "OTP expired or too many attempts."}
            )

        otp.attempts += 1
        otp.save(update_fields=["attempts"])

        data["user"] = user
        data["otp"] = otp
        return data


class ResendSignupOTPSerializer(serializers.Serializer):
    email = serializers.EmailField()

    OTP_EXPIRY_MINUTES = 10

    def validate_email(self, value):
        return value.lower().strip()

    def create(self, validated_data):
        email = validated_data["email"]
        user = User.objects.filter(
            email__iexact=email, is_active=True
        ).first()

        # Silently succeed if unknown/unverified to avoid email enumeration
        if not user or user.is_email_verified:
            return user

        PasswordResetOTP.objects.filter(
            user=user, purpose="email_verify", is_used=False
        ).update(is_used=True)

        code = f"{random.randint(0, 999999):06d}"
        PasswordResetOTP.objects.create(
            user=user,
            code=code,
            purpose="email_verify",
            expires_at=timezone.now() + timedelta(
                minutes=self.OTP_EXPIRY_MINUTES
            ),
        )

        try:
            send_otp_email(
                user, code, self.OTP_EXPIRY_MINUTES,
                subject="Verify your email",
            )
        except OTPDeliveryError as e:
            raise serializers.ValidationError({"error": e.user_msg})

        return user