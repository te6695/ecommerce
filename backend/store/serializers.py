from rest_framework import serializers
from django.utils.text import slugify
# CRITICAL FIX: Added missing CartItem, Order, OrderItem, and Refund models to imports
from .models import (
    Category, Product, ProductImage, Review, Inventory, 
    CartItem, Order, OrderItem, Refund
)


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["id", "name", "slug", "image"]


# CRITICAL FIX: Consolidated into a single definition with all necessary attributes
class ProductImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductImage
        fields = ["id", "image", "alt_text", "is_primary", "order"]


class ProductListSerializer(serializers.ModelSerializer):
    category = serializers.CharField(source="category.name", read_only=True)
    category_slug = serializers.CharField(source="category.slug", read_only=True)
    primary_image = serializers.SerializerMethodField()
    current_price = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    average_rating = serializers.SerializerMethodField()
    stock = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            "id", "name", "slug", "price", "discount_price", "current_price",
            "category", "category_slug", "brand",
            "primary_image", "average_rating", "stock",
        ]

    def get_primary_image(self, obj):
        img = obj.images.filter(is_primary=True).first() or obj.images.first()
        if not img:
            return None
        request = self.context.get("request")
        url = img.image.url
        return request.build_absolute_uri(url) if request else url

    def get_average_rating(self, obj):
        return obj.average_rating

    def get_stock(self, obj):
        inv = getattr(obj, "inventory", None)
        return inv.stock if inv else 0


class ProductDetailSerializer(ProductListSerializer):
    images = ProductImageSerializer(many=True, read_only=True)
    description = serializers.CharField()
    tags = serializers.CharField()

    class Meta(ProductListSerializer.Meta):
        fields = ProductListSerializer.Meta.fields + [
            "description", "tags", "images", "created_at",
        ]


class ReviewSerializer(serializers.ModelSerializer):
    user_email = serializers.EmailField(source="user.email", read_only=True)
    user_name = serializers.CharField(source="user.full_name", read_only=True)

    class Meta:
        model = Review
        fields = ["id", "rating", "comment", "created_at", "user_email", "user_name"]


class CategoryWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["id", "name", "slug", "description", "image", "is_active"]

    def validate_name(self, value):
        qs = Category.objects.filter(name__iexact=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("A category with this name already exists.")
        return value

    def create(self, validated_data):
        if not validated_data.get("slug"):
            validated_data["slug"] = slugify(validated_data["name"])
        return super().create(validated_data)


class ProductWriteSerializer(serializers.ModelSerializer):
    """For creating and updating products."""
    category = serializers.PrimaryKeyRelatedField(
        queryset=Category.objects.all(), required=False, allow_null=True
    )
    stock = serializers.IntegerField(required=False, min_value=0)
    reorder_level = serializers.IntegerField(required=False, min_value=0)

    class Meta:
        model = Product
        fields = [
            "id", "name", "slug", "description",
            "category", "price", "discount_price",
            "brand", "tags", "is_active",
            "stock", "reorder_level",
        ]

    def create(self, validated_data):
        stock = validated_data.pop("stock", 0)
        reorder = validated_data.pop("reorder_level", 5)

        if not validated_data.get("slug"):
            base = slugify(validated_data["name"])
            slug = base
            i = 1
            while Product.objects.filter(slug=slug).exists():
                i += 1
                slug = f"{base}-{i}"
            validated_data["slug"] = slug

        product = Product.objects.create(**validated_data)
        Inventory.objects.create(product=product, stock=stock, reorder_level=reorder)
        return product

    def update(self, instance, validated_data):
        stock = validated_data.pop("stock", None)
        reorder = validated_data.pop("reorder_level", None)

        for k, v in validated_data.items():
            setattr(instance, k, v)
        instance.save()

        if stock is not None or reorder is not None:
            inv, _ = Inventory.objects.get_or_create(product=instance)
            if stock is not None:
                inv.stock = stock
            if reorder is not None:
                inv.reorder_level = reorder
            inv.save()

        return instance


class InventorySerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source="product.name", read_only=True)
    product_slug = serializers.CharField(source="product.slug", read_only=True)
    is_low = serializers.BooleanField(read_only=True)

    class Meta:
        model = Inventory
        fields = [
            "id", "product", "product_name", "product_slug",
            "stock", "reorder_level", "is_low", "updated_at",
        ]
        read_only_fields = ["id", "updated_at", "product_name", "product_slug", "is_low"]


class CartItemSerializer(serializers.ModelSerializer):
    product_id = serializers.UUIDField(source="product.id", read_only=True)
    product_slug = serializers.CharField(source="product.slug", read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)
    unit_price = serializers.DecimalField(
        source="product.current_price", max_digits=12, decimal_places=2, read_only=True
    )
    image = serializers.SerializerMethodField()
    subtotal = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = CartItem
        fields = [
            "id", "product_id", "product_slug", "product_name",
            "unit_price", "image", "quantity", "subtotal",
        ]

    def get_image(self, obj):
        img = obj.product.images.filter(is_primary=True).first() or obj.product.images.first()
        if not img:
            return None
        request = self.context.get("request")
        url = img.image.url
        return request.build_absolute_uri(url) if request else url


class OrderItemSerializer(serializers.ModelSerializer):
    subtotal = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = OrderItem
        fields = ["id", "product_name", "unit_price", "quantity", "subtotal"]

class RefundSerializer(serializers.ModelSerializer):
    order_id = serializers.UUIDField(source="order.id", read_only=True)
    user_email = serializers.EmailField(source="user.email", read_only=True)
    proof_image = serializers.ImageField(read_only=True)

    class Meta:
        model = Refund
        fields = [
            "id", "order_id", "user_email", "reason", "amount",
            "status", "review_note", "created_at",
            "proof_image",  
        ]
        read_only_fields = ["status", "review_note", "created_at"]
class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    status_display = serializers.CharField(
        source="get_status_display", read_only=True
    )

    # NEW
    delivered_at = serializers.DateTimeField(read_only=True)
    confirmed_by_customer = serializers.BooleanField(read_only=True)
    warranty_expires_at = serializers.DateTimeField(read_only=True)
    warranty_active = serializers.BooleanField(read_only=True)

    refund = serializers.SerializerMethodField()   # ← expose nested refund

    class Meta:
        model = Order
        fields = [
            "id", "status", "status_display",
            "full_name", "phone", "shipping_address", "note",
            "total_amount", "chapa_checkout_url",
            "created_at", "paid_at",
            "delivered_at", "confirmed_by_customer",
            "warranty_expires_at", "warranty_active",
            "items", "refund",   # ← add refund
        ]

    def get_refund(self, obj):
        # Only include the most recent refund if any
        r = obj.refunds.order_by("-created_at").first()
        return RefundSerializer(r).data if r else None