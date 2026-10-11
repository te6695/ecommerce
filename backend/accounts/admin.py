from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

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
# ACCOUNT APPEALS  — fixed to match the AccountAppeal model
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