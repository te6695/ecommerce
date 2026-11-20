from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from django.core.exceptions import ValidationError
from django.contrib import messages

from .models import (
    User, Role, UserPermission, PermissionCatalog, AccountAppeal,
)
from .forms import AdminUserCreationForm, AdminUserChangeForm


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    add_form = AdminUserCreationForm
    form = AdminUserChangeForm
    model = User

    list_display = (
        "email", "full_name", "role", "is_profile_complete",
        "is_blocked", "is_active", "is_staff",
    )
    list_filter = ("role", "is_profile_complete", "is_blocked",
                   "is_active", "is_staff")
    search_fields = ("email", "full_name", "phone")
    ordering = ("email",)

    fieldsets = (
        (None, {"fields": ("email", "password")}),
        ("Personal Info", {"fields": ("full_name", "phone", "location")}),
        ("Role", {"fields": ("role",)}),
        ("Permissions", {
            "fields": ("is_active", "is_staff", "is_superuser",
                       "groups", "user_permissions"),
        }),
        ("Status", {
            "fields": ("is_profile_complete", "is_blocked",
                       "block_reason", "blocked_at", "must_change_password"),
        }),
        ("OAuth", {"fields": ("google_id", "is_google_user")}),
        ("Important Dates", {"fields": ("last_login", "date_joined")}),
    )

    add_fieldsets = (
        (None, {
            "classes": ("wide",),
            "fields": (
                "email", "full_name", "phone", "role",
                "password1", "password2",
            ),
        }),
    )

    readonly_fields = ("last_login", "date_joined")

    def has_delete_permission(self, request, obj=None):
        if obj and obj.id == request.user.id:
            return False
        if obj and obj.role and obj.role.name == "admin":
            return False
        return super().has_delete_permission(request, obj)

    def has_change_permission(self, request, obj=None):
        if obj and obj.id == request.user.id and obj.role and obj.role.name == "admin":
            return False
        return super().has_change_permission(request, obj)

    # ============================================================
    # SECURITY OVERRIDES
    # ============================================================
    def get_readonly_fields(self, request, obj=None):
        """
        Lock the 'role' field for customers and protect the admin role.
        """
        readonly = list(super().get_readonly_fields(request, obj))
        
        if obj:
            # If the user is currently a customer, lock the role dropdown
            if obj.role and obj.role.name == "customer":
                readonly.append("role")

            # If editing an admin, only another superuser can demote them
            if obj.role and obj.role.name == "admin" and not request.user.is_superuser:
                readonly.append("role")

        return readonly

    def formfield_for_foreignkey(self, db_field, request, **kwargs):
        """
        Hide the 'admin' role from the dropdown for non-superusers.
        """
        if db_field.name == "role":
            if not request.user.is_superuser:
                kwargs["queryset"] = Role.objects.exclude(name="admin")
        return super().formfield_for_foreignkey(db_field, request, **kwargs)

    def save_model(self, request, obj, form, change):
        """
        Hard block on the backend to prevent privilege escalation,
        even if someone tampers with the HTML form or API.
        """
        if change:
            original = User.objects.get(pk=obj.pk)

            # 1. Block changing a customer's role to anything else
            if original.role and original.role.name == "customer":
                if obj.role and original.role.name != obj.role.name:
                    messages.error(
                        request,
                        "Security Violation: A customer account's role cannot be changed."
                    )
                    raise ValidationError("Cannot change the role of a customer.")

            # 2. Block non-superusers from granting/revoking 'admin' role
            if original.role and original.role.name == "admin" and not request.user.is_superuser:
                if obj.role and original.role.name != obj.role.name:
                    messages.error(
                        request,
                        "Security Violation: Only superusers can modify an admin's role."
                    )
                    raise ValidationError("Only superusers can modify an admin's role.")

            # 3. Block non-superusers from assigning the 'admin' role
            if obj.role and obj.role.name == "admin":
                if not request.user.is_superuser and (not original.role or original.role.name != "admin"):
                    messages.error(
                        request,
                        "Security Violation: Only superusers can assign the admin role."
                    )
                    raise ValidationError("Only superusers can assign the admin role.")

        super().save_model(request, obj, form, change)


@admin.register(Role)
class RoleAdmin(admin.ModelAdmin):
    list_display = ("name", "description", "is_system_role", "created_at")
    search_fields = ("name",)
    list_filter = ("is_system_role",)


@admin.register(UserPermission)
class UserPermissionAdmin(admin.ModelAdmin):
    list_display = ("user", "permission_code", "granted", "granted_by", "granted_at")
    list_filter = ("granted", "permission_code")
    search_fields = ("user__email", "permission_code")
    autocomplete_fields = ("user", "granted_by")


@admin.register(PermissionCatalog)
class PermissionCatalogAdmin(admin.ModelAdmin):
    list_display = ("code", "label", "category")
    list_filter = ("category",)
    search_fields = ("code", "label")


# ============================================================
# ACCOUNT APPEALS
# ============================================================
@admin.register(AccountAppeal)
class AccountAppealAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "status", "created_at",
                    "reviewed_by", "reviewed_at")
    list_filter = ("status", "created_at")
    search_fields = ("user__email", "user__full_name", "message")
    readonly_fields = ("user", "message", "document", "created_at")
    actions = ["approve_selected", "reject_selected"]

    @admin.action(description="Approve & unblock user")
    def approve_selected(self, request, queryset):
        for appeal in queryset.filter(status="pending"):
            appeal.approve(request.user, "Approved via admin.")

    @admin.action(description="Reject appeal")
    def reject_selected(self, request, queryset):
        for appeal in queryset.filter(status="pending"):
            appeal.reject(request.user, "Rejected via admin.")