from django.db import migrations

def add_permission(apps, schema_editor):
    Role = apps.get_model('accounts', 'Role')
    PermissionCatalog = apps.get_model('accounts', 'PermissionCatalog')

    PermissionCatalog.objects.get_or_create(
        code='manage_delivery_zones',
        defaults={
            'label': 'Manage Delivery Zones',
            'category': 'orders',
            'description': 'Create/edit delivery polygons & stations.'
        }
    )

    try:
        role = Role.objects.get(name='order_manager')
        if 'manage_delivery_zones' not in role.default_permissions:
            role.default_permissions.append('manage_delivery_zones')
            role.save()
    except Role.DoesNotExist:
        pass

def remove_permission(apps, schema_editor):
    Role = apps.get_model('accounts', 'Role')
    try:
        role = Role.objects.get(name='order_manager')
        if 'manage_delivery_zones' in role.default_permissions:
            role.default_permissions.remove('manage_delivery_zones')
            role.save()
    except Role.DoesNotExist:
        pass

class Migration(migrations.Migration):
    dependencies = [
        ('accounts', '0015_alter_passwordresetotp_purpose'), 
    ]

    operations = [
        migrations.RunPython(add_permission, remove_permission),
    ]