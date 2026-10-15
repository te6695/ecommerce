"""
Seed the PermissionCatalog and Role tables with the default permissions
and role defaults required by the app.

This migration is idempotent — safe to re-run on any environment.
"""
from django.db import migrations


# ─────────────────────────────────────────────────────────────
# Permission catalog — one row per assignable task
# ─────────────────────────────────────────────────────────────
PERMISSIONS = [
    # ---- Admin: user & system management ----
    ("manage_users",           "Manage users",                "admin"),
    ("manage_permissions",     "Manage permissions & roles",  "admin"),
    ("block_customer",         "Block / unblock customers",   "admin"),
    ("manage_system_settings", "Manage system settings",      "admin"),

    # ---- Store manager ----
    ("manage_categories",      "Manage categories",           "store"),
    ("manage_products",        "Manage products",             "store"),
    ("manage_inventory",       "Manage inventory",            "store"),
    ("buy_via_supplier_api",   "Buy via supplier API",        "store"),

    # ---- Order manager ----
    ("manage_orders",          "Manage customer orders",      "orders"),
    ("manage_refunds",         "Review refunds & chats",      "orders"),

    # ---- Shared across staff ----
    ("view_reports",           "View reports",                "reports"),

    # ---- Customer-only (kept out of admin UI via category "customer") ----
    ("browse_products",        "Browse products",             "customer"),
    ("place_order",            "Place order",                 "customer"),
    ("view_own_orders",        "View own orders",             "customer"),
    ("cancel_own_order",       "Cancel own order",            "customer"),
    ("request_refund",         "Request refund",              "customer"),
    ("view_recommendations",   "View recommendations",        "customer"),
]


# ─────────────────────────────────────────────────────────────
# Role defaults
# ─────────────────────────────────────────────────────────────
ROLES = [
    (
        "admin",
        "Full system administrator",
        [
            "manage_users",
            "manage_permissions",
            "block_customer",
            "manage_system_settings",
            "manage_categories",
            "manage_products",
            "manage_inventory",
            "buy_via_supplier_api",
            "manage_orders",
            "manage_refunds",
            "view_reports",
        ],
    ),
    (
        "store_manager",
        "Manages products, categories, inventory",
        [
            "manage_categories",
            "manage_products",
            "manage_inventory",
            "buy_via_supplier_api",
            "view_reports",
        ],
    ),
    (
        "order_manager",
        "Handles orders, refunds, shipping, chats",
        [
            "manage_orders",
            "manage_refunds",
            "view_reports",
        ],
    ),
    (
        "customer",
        "Buys products online",
        [
            "browse_products",
            "place_order",
            "view_own_orders",
            "cancel_own_order",
            "request_refund",
            "view_recommendations",
        ],
    ),
]


def seed(apps, schema_editor):
    PermissionCatalog = apps.get_model("accounts", "PermissionCatalog")
    Role = apps.get_model("accounts", "Role")

    # Upsert permission catalog
    for code, label, category in PERMISSIONS:
        PermissionCatalog.objects.update_or_create(
            code=code,
            defaults={"label": label, "category": category},
        )

    # Upsert roles — only create if missing; don't clobber admin edits
    for name, description, perms in ROLES:
        Role.objects.update_or_create(
            name=name,
            defaults={
                "description": description,
                "default_permissions": perms,
                "is_system_role": True,
            },
        )


def unseed(apps, schema_editor):
    PermissionCatalog = apps.get_model("accounts", "PermissionCatalog")
    Role = apps.get_model("accounts", "Role")
    PermissionCatalog.objects.filter(
        code__in=[p[0] for p in PERMISSIONS]
    ).delete()
    Role.objects.filter(name__in=[r[0] for r in ROLES]).delete()


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0005_passwordresetotp"),
    ]

    operations = [
        migrations.RunPython(seed, unseed),
    ]