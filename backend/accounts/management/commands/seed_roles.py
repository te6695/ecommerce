from django.core.management.base import BaseCommand
from accounts.models import Role, PermissionCatalog


class Command(BaseCommand):
    help = "Seed default roles and permission catalog."

    def handle(self, *args, **options):
        # ---------- Permission catalog ----------
        perms = [
            # Admin tasks
            ("manage_users",           "Manage Users",                 "admin"),
            ("manage_permissions",     "Manage Permissions & Roles",   "admin"),
            ("manage_system_settings", "Manage System Settings",       "admin"),
            ("block_customer",         "Block / Unblock Customer",     "admin"),
            ("view_analytics",         "View Analytics Dashboard",     "admin"),

            # Store manager tasks
            ("manage_products",        "Manage Products",              "store"),
            ("manage_categories",      "Manage Categories",            "store"),
            ("manage_inventory",       "Manage Inventory",             "store"),
            ("buy_via_supplier_api",   "Buy Products via Supplier API","store"),

            # Order manager tasks
            ("manage_orders",          "Manage Customer Orders",       "orders"),
            ("manage_refunds",         "Manage Refunds",               "orders"),
            ("review_shipping",        "Review Shipping Delay",        "orders"),
            ("ensure_shipping",        "Ensure Shipping Success",      "orders"),

            # Reporting
            ("view_reports",           "View Reports Dashboard",       "reports"),

            # Customer tasks
            ("browse_products",        "Browse Products",              "customer"),
            ("place_order",            "Place Order",                  "customer"),
            ("view_own_orders",        "View Own Orders",              "customer"),
            ("cancel_own_order",       "Cancel Own Order",             "customer"),
            ("request_refund",         "Request Refund",               "customer"),
            ("view_recommendations",   "Receive Recommendations",      "customer"),
        ]

        for code, label, cat in perms:
            PermissionCatalog.objects.update_or_create(
                code=code,
                defaults={"label": label, "category": cat},
            )
        self.stdout.write(self.style.SUCCESS(f"✔ Seeded {len(perms)} permissions"))

        # ---------- Roles ----------
        roles = [
            (
                "admin",
                "Full system access",
                ["*"],
            ),
            (
                "store_manager",
                "Manages products, categories, and inventory",
                [
                    "manage_products", "manage_categories",
                    "manage_inventory", "view_reports",
                ],
            ),
            (
                "order_manager",
                "Manages orders, refunds, and shipping",
                [
                    "manage_orders", "manage_refunds",
                    "review_shipping", "ensure_shipping", "view_reports",
                ],
            ),
            (
                "customer",
                "Buys products online",
                [
                    "browse_products", "place_order", "view_own_orders",
                    "cancel_own_order", "request_refund", "view_recommendations",
                ],
            ),
        ]

        for name, desc, perms in roles:
            Role.objects.update_or_create(
                name=name,
                defaults={
                    "description": desc,
                    "default_permissions": perms,
                    "is_system_role": True,
                },
            )
        self.stdout.write(self.style.SUCCESS(f"✔ Seeded {len(roles)} roles"))
        self.stdout.write(self.style.SUCCESS("Done."))