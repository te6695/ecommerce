from django.contrib import admin

from .models import (
    SupplierConnection, SupplierOrderLink, SupplierSyncLog, SupplierWebhookEvent,
)


@admin.register(SupplierConnection)
class SupplierConnectionAdmin(admin.ModelAdmin):
    list_display = ("name", "base_url", "default_markup_percent", "is_active", "last_synced_at")
    search_fields = ("name", "base_url")


@admin.register(SupplierSyncLog)
class SupplierSyncLogAdmin(admin.ModelAdmin):
    list_display = ("connection", "status", "products_created", "products_updated", "started_at")
    list_filter = ("status", "connection")


@admin.register(SupplierOrderLink)
class SupplierOrderLinkAdmin(admin.ModelAdmin):
    list_display = ("order", "connection", "supplier_order_number", "supplier_status", "updated_at")
    search_fields = ("supplier_order_number", "order__id")


@admin.register(SupplierWebhookEvent)
class SupplierWebhookEventAdmin(admin.ModelAdmin):
    list_display = ("connection", "event_type", "event_id", "processed_at", "received_at")