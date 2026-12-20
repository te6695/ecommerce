# store/supplier_serializers.py

from rest_framework import serializers

from .models import (
    SupplierConnection,
    SupplierProduct,
    SupplierPurchaseOrder,
    SupplierPurchaseOrderItem,
    SupplierGoodsReceipt,
    SupplierGoodsReceiptItem,
)


class SupplierConnectionSerializer(serializers.ModelSerializer):
    class Meta:
        model = SupplierConnection
        fields = [
            "id",
            "supplier_name",
            "supplier_id",
            "api_base_url",
            "is_active",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class SupplierProductSerializer(serializers.ModelSerializer):
    class Meta:
        model = SupplierProduct
        fields = [
            "id",
            "supplier_product_id",
            "supplier_variant_id",
            "supplier_sku",
            "product_name",
            "variant_name",
            "description",
            "image_url",
            "wholesale_price",
            "supplier_stock",
            "minimum_order_quantity",
            "local_product",
            "local_product_image",
            "is_active",
            "last_synced_at",
        ]
        read_only_fields = fields


class SupplierPurchaseOrderItemSerializer(serializers.ModelSerializer):
    remaining_quantity = serializers.IntegerField(read_only=True)
    publishable_quantity = serializers.IntegerField(read_only=True)
    shipped_quantity = serializers.IntegerField(source="quantity", read_only=True)
    wholesale_price = serializers.SerializerMethodField()
    subtotal = serializers.DecimalField(
        max_digits=14, decimal_places=2, read_only=True
    )

    class Meta:
        model = SupplierPurchaseOrderItem
        fields = [
            "id",
            "supplier_product",
            "supplier_variant_id",
            "product_name",
            "sku",
            "color",
            "size",
            "unit_price",
            "wholesale_price",
            "quantity",
            "shipped_quantity",
            "delivered_quantity",
            "remaining_quantity",
            "published_quantity",
            "publishable_quantity",
            "published_at",
            "subtotal",
        ]
        read_only_fields = fields

    def get_wholesale_price(self, obj):
        return str(obj.unit_price or (obj.supplier_product.wholesale_price if obj.supplier_product else 0))
class SupplierPurchaseOrderSerializer(serializers.ModelSerializer):
    items = SupplierPurchaseOrderItemSerializer(many=True, read_only=True)
    payment_status = serializers.SerializerMethodField()

    class Meta:
        model = SupplierPurchaseOrder
        fields = [
            "id",
            "supplier_order_id",
            "reference_number",
            "status",
            "payment_status",
            "total_amount",
            "currency",
            "notes",
            "items",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_payment_status(self, obj):
        response = obj.supplier_response or {}
        if isinstance(response, dict):
            if response.get("payment_status"):
                return response["payment_status"]
        if hasattr(obj, "payment_status") and obj.payment_status:
            return obj.payment_status
        return "pending"


class SupplierGoodsReceiptItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = SupplierGoodsReceiptItem
        fields = [
            "id",
            "purchase_order_item",
            "received_quantity",
            "damaged_quantity",
            "accepted_quantity",
        ]
        read_only_fields = fields


class SupplierGoodsReceiptSerializer(serializers.ModelSerializer):
    items = SupplierGoodsReceiptItemSerializer(many=True)

    class Meta:
        model = SupplierGoodsReceipt
        fields = [
            "id",
            "receipt_number",
            "order",
            "received_by",
            "received_at",
            "notes",
            "inventory_updated",
            "inventory_updated_at",
            "items",
        ]
        read_only_fields = [
            "id",
            "receipt_number",
            "received_by",
            "received_at",
            "inventory_updated",
            "inventory_updated_at",
        ]