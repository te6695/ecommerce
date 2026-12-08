# accounts/authentication.py
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework.exceptions import PermissionDenied
from .models import SystemSettings

class BlockedUserAwareJWTAuthentication(JWTAuthentication):
    def authenticate(self, request):
        result = super().authenticate(request)
        if result is None:
            return None
        
        user, token = result
        
        # Load settings to get the admin's email
        sys_settings = SystemSettings.load()
        support_email = sys_settings.support_email  # Dynamic, no fallback

        # 1. Check System Maintenance FIRST
        if not sys_settings.system_login_enabled and not (user.is_superuser or (user.role and user.role.name == "admin")):
            raise PermissionDenied(
                detail={
                    "error": sys_settings.block_reason or "System is under maintenance.",
                    "maintenance": True,
                    "schedule": sys_settings.maintenance_scheduled_at.isoformat() if sys_settings.maintenance_scheduled_at else None,
                    "support_email": support_email # <-- Pass to frontend
                },
                code="system_maintenance"
            )

        # 2. Check User Block
        if user.is_blocked:
            raise PermissionDenied(
                detail={
                    "error": "Your account has been blocked.",
                    "blocked": True,
                    "block_reason": user.block_reason or "Blocked by an administrator.",
                    "support_email": support_email 
                },
                code="user_blocked"
            )
            
        return user, token