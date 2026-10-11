from django.utils.deprecation import MiddlewareMixin

class ScopeGuardMiddleware(MiddlewareMixin):
    """
    Optional defense-in-depth. Verifies that a request coming from
    admin.<host> is only made by an admin, and manage.<host> only by managers.
    """
    def process_request(self, request):
        host = request.get_host().split(":")[0]
        scope = None
        if host.startswith("admin."):
            scope = "admin"
        elif host.startswith("manage."):
            scope = "manage"

        if not scope:
            return None  # shop scope, no restriction beyond normal auth

        user = getattr(request, "user", None)
        if not user or not user.is_authenticated:
            return None  # login route is fine

        if scope == "admin" and (not user.role or user.role.name != "admin"):
            return JsonResponse({"error": "Not authorized for admin scope"}, status=403)
        if scope == "manage" and (not user.role or user.role.name not in
                                   ("store_manager", "order_manager", "admin")):
            return JsonResponse({"error": "Not authorized for manage scope"}, status=403)

        return None