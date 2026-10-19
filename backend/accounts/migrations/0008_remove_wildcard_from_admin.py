from django.db import migrations

def update_admin_role(apps, schema_editor):
    Role = apps.get_model('accounts', 'Role')
    admin_role = Role.objects.filter(name="admin").first()
    if admin_role and "*" in admin_role.default_permissions:
        admin_role.default_permissions = [
            "manage_users",
            "manage_permissions",
            "block_customer",
            "manage_system_settings",
            "view_reports"
        ]
        admin_role.save()

def reverse_update_admin_role(apps, schema_editor):
    Role = apps.get_model('accounts', 'Role')
    admin_role = Role.objects.filter(name="admin").first()
    if admin_role:
        admin_role.default_permissions = ["*"]
        admin_role.save()

class Migration(migrations.Migration):
    dependencies = [
        ('accounts', '0007_alter_role_default_permissions_alter_role_name'), 
    ]

    operations = [
        migrations.RunPython(update_admin_role, reverse_update_admin_role),
    ]