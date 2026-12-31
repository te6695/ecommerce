from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models
from django.utils import timezone
import uuid
from django.core.exceptions import ValidationError


# ============================================================
# ROLE
# ============================================================
class Role(models.Model):
    """
    A role is an identity bucket (admin, store_manager, order_manager, customer).
    Each role carries a DEFAULT set of permission codes.
    Admin can override any of these per-user in UserPermission.
    """
    ROLE_CHOICES = [
        ("customer", "Customer"),
        ("store_manager", "Store Manager"),
        ("order_manager", "Order Manager"),
        ("admin", "Admin"),
        ("supplier","Supplier")
    ]

    name = models.TextField(max_length=50, unique=True)
    description = models.TextField(blank=True)

    # List of permission codes granted by default.
    # Example: ["manage_products", "manage_inventory", "view_reports"]
    default_permissions = models.JSONField(default=list, blank=True)

    # System roles cannot be deleted from the admin UI
    is_system_role = models.BooleanField(default=True)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name   # <-- ADD THIS LINE

# ============================================================
# USER MANAGER
# ============================================================
class UserManager(BaseUserManager):
    def create_user(self, email, password=None, **extra):
        if not email:
            raise ValueError("Email is required")
        email = self.normalize_email(email)
        user = self.model(email=email, **extra)

        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()   # Google-only

        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra):
        extra.setdefault("is_staff", True)
        extra.setdefault("is_superuser", True)
        user = self.create_user(email, password, **extra)

        admin_role, _ = Role.objects.get_or_create(
            name="admin",
            defaults={
                "description": "Full system access",
                "default_permissions": [
                    "manage_users",
                    "manage_permissions",
                    "block_customer",
                    "manage_system_settings",
                    "view_reports"
                ],
                "is_system_role": True,
            },
        )
        user.role = admin_role
        user.is_profile_complete = True
        user.save(using=self._db)
        return user


# ============================================================
# USER
# ============================================================
class User(AbstractBaseUser, PermissionsMixin):
    """
    One table for every role. Role is the identity bucket;
    permissions are computed as: role defaults ± per-user overrides.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    # Identity
    email = models.EmailField(unique=True)
    full_name = models.CharField(max_length=150, blank=True)
    phone = models.CharField(max_length=20, blank=True)
    location = models.CharField(max_length=200, blank=True)
    
    pending_email = models.EmailField(blank=True, null=True)
    # OAuth
    google_id = models.CharField(max_length=100, blank=True, null=True, unique=True)
    is_google_user = models.BooleanField(default=False)
    # 2FA
    two_factor_enabled = models.BooleanField(default=False)
    two_factor_secret = models.CharField(max_length=255, blank=True, null=True)
    backup_codes = models.JSONField(default=list, blank=True)
    # telegram 
    telegram_link_code_expires_at = models.DateTimeField(null=True, blank=True)
    telegram_notifications_enabled = models.BooleanField(default=True)
    telegram_chat_id = models.CharField(max_length=50, blank=True, null=True)
    telegram_link_code = models.CharField(max_length=20, blank=True, null=True)
    # Role (identity)
    role = models.ForeignKey(
        Role, on_delete=models.SET_NULL, null=True, blank=True, related_name="users"
    )

    # Profile gate
    is_profile_complete = models.BooleanField(default=False)
    is_email_verified = models.BooleanField(default=False)

    # Account status
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    is_blocked = models.BooleanField(default=False)
    block_reason = models.CharField(max_length=255, blank=True)
    blocked_at = models.DateTimeField(null=True, blank=True)

    # Manager onboarding
    created_by = models.ForeignKey(
        "self", on_delete=models.SET_NULL, null=True, blank=True,
        related_name="created_users",
    )
    must_change_password = models.BooleanField(default=False)

    # Timestamps
    date_joined = models.DateTimeField(default=timezone.now)
    last_login = models.DateTimeField(null=True, blank=True)
    failed_login_attempts = models.PositiveIntegerField(default=0)
    last_failed_login = models.DateTimeField(null=True, blank=True)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = []

    class Meta:
        ordering = ["-date_joined"]

    def __str__(self):
        return f"{self.email} [{self.role.name if self.role else 'no role'}]"

    def has_perm_code(self, perm_code: str) -> bool:
        # 1. Superuser → always allowed
        if self.is_superuser:
            return True

        # 2. Per-user override wins (grant OR deny)
        override = self.permission_overrides.filter(
            permission_code=perm_code
        ).first()
        if override is not None:
            return override.granted

        # 3. Role defaults
        if self.role:
            defaults = self.role.default_permissions or []
            if perm_code in defaults:
                return True

        return False

    def get_effective_permissions(self):
        """Return the final set of permission codes for this user."""
        if self.is_superuser:
            return ["*"]

        effective = set(self.role.default_permissions or []) if self.role else set()

        for ov in self.permission_overrides.all():
            if ov.granted:
                effective.add(ov.permission_code)
            else:
                effective.discard(ov.permission_code)

        return sorted(effective)

    @property
    def can_buy(self):
        if self.is_blocked:
            return False
        if not self.is_profile_complete:
            return False
        if not self.has_perm_code("place_order"):
            return False
        return True
    def clean(self):
        super().clean()
        # Signup flow sets `_from_signup` on the instance before save.
        if self.role and self.role.name == "customer":
            if not getattr(self, "_from_signup", False):
                # Not necessarily an error — admin can still edit customers.
                # Only warn: this hook is a soft guard, not a hard block.
                pass

class TelegramSettings(models.Model):
    """Singleton-ish flags the admin can flip from web UI or via bot."""
    support_enabled = models.BooleanField(default=True)
    order_notifications_enabled = models.BooleanField(default=True)
    login_enabled = models.BooleanField(default=True)
    ai_assist_enabled = models.BooleanField(default=True)
    broadcast_enabled = models.BooleanField(default=True)

    @classmethod
    def load(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj
# ============================================================
# USER PERMISSION OVERRIDE
# ============================================================
class UserPermission(models.Model):
    """
    Admin grants or denies a single permission code for a specific user,
    overriding the role's default for that user only.
    """
    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="permission_overrides"
    )
    permission_code = models.CharField(max_length=100)
    granted = models.BooleanField(default=True)
    granted_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="granted_permissions",
    )
    granted_at = models.DateTimeField(auto_now_add=True)
    note = models.CharField(max_length=255, blank=True)

    class Meta:
        unique_together = ("user", "permission_code")
        ordering = ["user__email", "permission_code"]

    def __str__(self):
        action = "GRANT" if self.granted else "DENY"
        return f"{action} {self.permission_code} → {self.user.email}"


# ============================================================
# PERMISSION CATALOG (drives the admin UI checkboxes)
# ============================================================
class PermissionCatalog(models.Model):
    """
    Central registry of every assignable task in the system.
    Admin UI reads this to render checkboxes.
    """
    code = models.CharField(max_length=100, unique=True)
    label = models.CharField(max_length=150)
    category = models.CharField(max_length=50, blank=True)
    description = models.TextField(blank=True)

    class Meta:
        ordering = ["category", "code"]

    def __str__(self):
        return f"{self.code} — {self.label}"

class AccountAppeal(models.Model):
    """
    A blocked customer submits an appeal with a message and optional document.
    Admins see all pending appeals in the dashboard and Django admin.
    """
    STATUS_CHOICES = [
        ("pending", "Pending"),
        ("approved", "Approved"),
        ("rejected", "Rejected"),
    ]

    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="appeals"
    )
    message = models.TextField()
    document = models.FileField(
        upload_to="appeals/%Y/%m/", null=True, blank=True
    )

    status = models.CharField(
        max_length=10, choices=STATUS_CHOICES, default="pending"
    )

    created_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)
    reviewed_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="reviewed_appeals",
    )
    review_note = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"Appeal by {self.user.email} [{self.status}]"

    def approve(self, admin_user, note=""):
        """Approve: unblock the user and mark resolved."""
        self.status = "approved"
        self.reviewed_by = admin_user
        self.reviewed_at = timezone.now()
        self.review_note = note
        self.save()

        # Unblock the user
        self.user.is_blocked = False
        self.user.block_reason = ""
        self.user.blocked_at = None
        self.user.save(update_fields=["is_blocked", "block_reason", "blocked_at"])

    def reject(self, admin_user, note=""):
        """Reject: keep blocked, mark resolved."""
        self.status = "rejected"
        self.reviewed_by = admin_user
        self.reviewed_at = timezone.now()
        self.review_note = note
        self.save()
class PasswordResetOTP(models.Model):
    """
    Stores a one-time password for:
      - resetting a user's password  (purpose="password_reset")
      - verifying a new signup email (purpose="email_verify")
    - `code` is a 6-digit numeric OTP.
    - Expires after OTP_EXPIRY_MINUTES.
    - Marked used after successful verification to prevent replay.
    """
    PURPOSE_CHOICES = [
        ("password_reset", "Password Reset"),
        ("email_verify", "Email Verification"),
        ("email_change", "Email Change Confirmation"),
    ]

    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="password_otps"
    )
    code = models.CharField(max_length=6)
    purpose = models.CharField(
        max_length=20, choices=PURPOSE_CHOICES, default="password_reset"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    is_used = models.BooleanField(default=False)
    attempts = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["user", "code", "is_used", "purpose"])]

    def is_valid(self):
        return (
            not self.is_used
            and self.attempts < 5
            and timezone.now() < self.expires_at
        )

    def __str__(self):
        return (
            f"OTP[{self.purpose}] for {self.user.email} "
            f"({'used' if self.is_used else 'active'})"
        )
class Notification(models.Model):
    TYPE_CHOICES = [
        # Customer
        ("payment_success", "Payment Successful"),
        ("payment_failed", "Payment Failed"),
        ("abandoned_cart", "Abandoned Cart"),
        ("refund_deadline", "Refund Deadline"),
        ("price_discount", "Price Discount"),

        # Staff
        ("refund_request", "Refund Request"),
        ("delivery_verification_overdue", "Delivery Verification Overdue"),
        ("chat_queue", "Chat Queue"),
        ("low_stock", "Low Stock"),
        ("frequent_purchase", "Frequently Purchased Product"),

        # Existing/general
        ("order", "Order"),
        ("payment", "Payment"),
        ("shipping", "Shipping"),
        ("delivery", "Delivery"),
        ("checkout_dropoff", "Checkout Drop-off"),
        ("browse_abandonment", "Browse Abandonment"),
        ("back_in_stock", "Back in Stock"),
        ("promotion", "Promotion"),
        ("new_product", "New Product"),
        ("review", "Review"),
        ("welcome", "Welcome"),
        ("win_back", "Win Back"),
        ("refund", "Refund"),
        ("chat", "Chat"),
    ]

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="notifications",
    )

    notification_type = models.CharField(
        max_length=40,
        choices=TYPE_CHOICES,
    )

    title = models.CharField(max_length=255)
    message = models.TextField()

    link = models.CharField(
        max_length=500,
        blank=True,
        default="",
    )

    dedupe_key = models.CharField(
        max_length=255,
        blank=True,
        default="",
        db_index=True,
    )

    metadata = models.JSONField(
        default=dict,
        blank=True,
    )

    is_read = models.BooleanField(default=False)

    created_at = models.DateTimeField(auto_now_add=True)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["user", "is_read", "-created_at"]
            ),
            models.Index(
                fields=["notification_type", "-created_at"]
            ),
        ]

    def __str__(self):
        return f"{self.user.email} - {self.title}"

class SystemSettings(models.Model):
    """
    Singleton model to store global system settings.
    Only one row should exist in this table.
    """
    # Store Details
    store_name = models.CharField(max_length=100, default="AI Store")
    support_email = models.EmailField(default="support@aistore.local")
    currency = models.CharField(max_length=10, default="ETB")
    low_stock_threshold = models.PositiveIntegerField(default=5)

    # Access Toggles
    allow_customer_signup = models.BooleanField(default=True)
    allow_google_login = models.BooleanField(default=True)
    system_login_enabled = models.BooleanField(default=True)
    system_signup_enabled = models.BooleanField(default=True)

    # Maintenance / Block Reason
    block_reason = models.TextField(blank=True, help_text="Reason shown to users when login/signup is disabled.")
    maintenance_scheduled_at = models.DateTimeField(null=True, blank=True, help_text="Optional: When the system will be back online.")

    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "System Setting"
        verbose_name_plural = "System Settings"

    def __str__(self):
        return "Global System Settings"

    def save(self, *args, **kwargs):
        # Ensure this is a singleton (only one row)
        self.pk = 1
        super().save(*args, **kwargs)

    @classmethod
    def load(cls):
        obj, created = cls.objects.get_or_create(pk=1)
        return obj

   