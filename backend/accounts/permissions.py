from rest_framework.permissions import BasePermission
from rest_framework import serializers
from .models import User


class HasPermCode(BasePermission):
    """
    Usage in views:
        permission_classes = [IsAuthenticated, HasPermCode]
        required_permission = "manage_users"
    Checks override → role default via User.has_perm_code().
    """
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        code = getattr(view, "required_permission", None)
        if not code:
            return True
        return request.user.has_perm_code(code)


class CanBuy(BasePermission):
    """Customer must be unblocked AND profile complete."""
    def has_permission(self, request, view):
        u = request.user
        return bool(u and u.is_authenticated and getattr(u, "can_buy", False))


class UserSerializer(serializers.ModelSerializer):
    role = serializers.SerializerMethodField()
    effective_permissions = serializers.SerializerMethodField()
    can_buy = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id", "email", "full_name", "phone", "location",
            "role", "is_profile_complete", "is_blocked", "block_reason",
            "must_change_password", "effective_permissions", "can_buy",
        ]

    def get_role(self, obj):
        return obj.role.name if obj.role else None

    def get_effective_permissions(self, obj):
        return obj.get_effective_permissions()

    def get_can_buy(self, obj):
        return obj.can_buy
