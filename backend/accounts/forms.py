from django import forms
from django.contrib.auth.forms import UserCreationForm, UserChangeForm
from .models import User, Role


# ============================================================
# ROLES ASSIGNABLE BY ADMIN IN THE DJANGO ADMIN PANEL
# ============================================================
# Only managers can be created by an admin.
# Customers self-register. Admin role is granted via superuser only.
ADMIN_ASSIGNABLE_ROLES = ["store_manager", "order_manager", "admin"]


class AdminUserCreationForm(UserCreationForm):
    """
    Used by Django admin when the superuser clicks 'Add User'.
    Filters role choices so 'customer' is never selectable here.
    """
    role = forms.ModelChoiceField(
        queryset=Role.objects.filter(name__in=ADMIN_ASSIGNABLE_ROLES),
        required=True,
        help_text="Customers self-register. Only assign manager or admin roles here.",
    )

    class Meta:
        model = User
        fields = ("email", "role", "full_name", "phone", "password1", "password2")


class AdminUserChangeForm(UserChangeForm):
    """
    Used when editing an existing user in the admin.
    Same filter — you cannot reassign someone to 'customer' from admin.
    (If you want that ability, just remove the filter below.)
    """
    role = forms.ModelChoiceField(
        queryset=Role.objects.filter(name__in=ADMIN_ASSIGNABLE_ROLES),
        required=False,
    )

    class Meta:
        model = User
        fields = "__all__"