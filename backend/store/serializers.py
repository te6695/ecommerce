from rest_framework import serializers
from django.utils.text import slugify

from .models import (
    Category, Product, ProductImage, Inventory, Review,
    CartItem, Order, OrderItem, Refund,
    ChatThread, ChatMessage,
    ProductVariant, ProductMedia,   # ← ADDED
)


# ============================================================
# CATEGORIES / PRODUCTS
# ============================================================
class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["id", "name", "slug", "image"]


class ProductImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductImage
        fields = ["id", "image", "alt_text", "is_primary", "order"]


# ---- Variants & Media (defined BEFORE consumers) ----
class ProductVariantSerializer(serializers.ModelSerializer):
    price_override = serializers.DecimalField(
        max_digits=10, decimal_places=2,
        required=False, allow_null=True, min_value=0,
    )
    stock = serializers.IntegerField(required=False, min_value=0)

    class Meta:
        model = ProductVariant
        fields = [
            "id", "color", "color_hex", "size", "sku",
            "price_override", "stock", "is_active",
        ]


class ProductMediaSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()
    file = serializers.FileField(write_only=True, required=False)

    IMAGE_EXTENSIONS = {"jpg", "jpeg", "png", "webp", "gif"}
    VIDEO_EXTENSIONS = {"mp4", "webm", "mov", "m4v", "ogg"}
    MAX_IMAGE_MB = 10
    MAX_VIDEO_MB = 100

    class Meta:
        model = ProductMedia
        fields = [
            "id", "media_type", "url", "file", "alt_text",
            "is_overlay", "overlay_x", "overlay_y", "overlay_width",
            "is_primary", "order",
        ]
        read_only_fields = ["id", "url"]

    def get_url(self, obj):
        if not obj.file:
            return None
        request = self.context.get("request")
        url = obj.file.url
        return request.build_absolute_uri(url) if request else url

    def validate(self, attrs):
        f = attrs.get("file")
        media_type = attrs.get("media_type", "image")

        if self.instance is None and not f:
            raise serializers.ValidationError({"file": "File is required."})

        if f:
            ext = (f.name.rsplit(".", 1)[-1] or "").lower()
            if media_type == "image":
                if ext not in self.IMAGE_EXTENSIONS:
                    raise serializers.ValidationError(
                        {"file": f"Unsupported image format: .{ext}. Allowed: {sorted(self.IMAGE_EXTENSIONS)}"}
                    )
                if f.size > self.MAX_IMAGE_MB * 1024 * 1024:
                    raise serializers.ValidationError(
                        {"file": f"Image too large (max {self.MAX_IMAGE_MB} MB)."}
                    )
            elif media_type == "video":
                if ext not in self.VIDEO_EXTENSIONS:
                    raise serializers.ValidationError(
                        {"file": f"Unsupported video format: .{ext}. Allowed: {sorted(self.VIDEO_EXTENSIONS)}"}
                    )
                if f.size > self.MAX_VIDEO_MB * 1024 * 1024:
                    raise serializers.ValidationError(
                        {"file": f"Video too large (max {self.MAX_VIDEO_MB} MB)."}
                    )
            else:
                raise serializers.ValidationError(
                    {"media_type": "Must be 'image' or 'video'."}
                )

        # Overlay only makes sense for images
        if attrs.get("is_overlay") and attrs.get("media_type") == "video":
            raise serializers.ValidationError(
                {"is_overlay": "Video cannot be used as overlay."}
            )

        return attrs

# ---- Product list/detail ----
class ProductListSerializer(serializers.ModelSerializer):
    category = serializers.CharField(source="category.name", read_only=True)
    category_slug = serializers.CharField(source="category.slug", read_only=True)
    primary_image = serializers.SerializerMethodField()
    stock = serializers.SerializerMethodField()
    current_price = serializers.DecimalField(
        max_digits=10, decimal_places=2, read_only=True
    )
    average_rating = serializers.SerializerMethodField()
    availability = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            "id", "name", "slug", "price", "discount_price", "current_price",
            "category", "category_slug", "brand", "tags",
            "primary_image", "average_rating",
            "availability",
            "is_active",
            "stock",
        ]

    def get_stock(self, obj):
        inv = getattr(obj, "inventory", None)
        return inv.stock if inv else 0

    def _inv(self, obj):
        return getattr(obj, "inventory", None)

    def get_primary_image(self, obj):
        # Prefer ProductMedia marked primary
        media = obj.media.filter(media_type="image", is_primary=True).first()
        if media and media.file:
            request = self.context.get("request")
            url = media.file.url
            return request.build_absolute_uri(url) if request else url

        img = obj.images.filter(is_primary=True).first() or obj.images.first()
        if not img:
            return None
        request = self.context.get("request")
        url = img.image.url
        return request.build_absolute_uri(url) if request else url

    def get_average_rating(self, obj):
        return obj.average_rating

    def get_availability(self, obj):
        """
        state:
          - "out"  → stock == 0
          - "low"  → stock <= reorder_level
          - "in"   → otherwise
        """
        inv = self._inv(obj)
        stock = inv.stock if inv else 0
        reorder = inv.reorder_level if inv else 0

        if stock == 0:
            state = "out"
        elif stock <= reorder:
            state = "low"
        else:
            state = "in"

        return {
            "state": state,
            "stock": stock,
            "reorder_level": reorder,
            "can_buy": stock > 0,
        }


class ProductDetailSerializer(ProductListSerializer):
    images = ProductImageSerializer(many=True, read_only=True)
    variants = ProductVariantSerializer(many=True, read_only=True)
    media = ProductMediaSerializer(many=True, read_only=True)
    description = serializers.CharField()
    tags = serializers.CharField()

    class Meta(ProductListSerializer.Meta):
        fields = ProductListSerializer.Meta.fields + [
            "description", "tags", "images", "variants", "media", "created_at",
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
    category = serializers.PrimaryKeyRelatedField(
        queryset=Category.objects.all(), required=False, allow_null=True
    )
    stock = serializers.IntegerField(required=False, min_value=0)
    reorder_level = serializers.IntegerField(required=False, min_value=0)
    is_active = serializers.BooleanField(default=True)
    slug = serializers.SlugField(required=False, allow_blank=True)

    class Meta:
        model = Product
        fields = [
            "id", "name", "name_am",
            "slug", "description", "description_am",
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


# ============================================================
# CART
# ============================================================
class CartItemSerializer(serializers.ModelSerializer):
    product_id = serializers.UUIDField(source="product.id", read_only=True)
    product_slug = serializers.CharField(source="product.slug", read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)
    unit_price = serializers.DecimalField(
        source="product.current_price", max_digits=12, decimal_places=2, read_only=True
    )
    image = serializers.SerializerMethodField()
    subtotal = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    stock = serializers.SerializerMethodField()

    class Meta:
        model = CartItem
        fields = [
            "id", "product_id", "product_slug", "product_name",
            "unit_price", "image", "quantity", "subtotal", "stock",
        ]

    def get_image(self, obj):
        media = obj.product.media.filter(media_type="image", is_primary=True).first()
        if media and media.file:
            request = self.context.get("request")
            url = media.file.url
            return request.build_absolute_uri(url) if request else url

        img = obj.product.images.filter(is_primary=True).first() or obj.product.images.first()
        if not img:
            return None
        request = self.context.get("request")
        url = img.image.url
        return request.build_absolute_uri(url) if request else url

    def get_stock(self, obj):
        inv = getattr(obj.product, "inventory", None)
        return inv.stock if inv else 0


# ============================================================
# ORDER ITEMS
# ============================================================
class OrderItemSerializer(serializers.ModelSerializer):
    subtotal = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = OrderItem
        fields = ["id", "product_name", "unit_price", "quantity", "subtotal"]


# ============================================================
# CHAT
# ============================================================
class ChatMessageSerializer(serializers.ModelSerializer):
    sender_name = serializers.CharField(source="sender.full_name", read_only=True)
    sender_email = serializers.EmailField(source="sender.email", read_only=True)
    sender_role = serializers.CharField(source="sender.role.name", read_only=True)
    image = serializers.ImageField(read_only=True)

    class Meta:
        model = ChatMessage
        fields = [
            "id", "thread", "sender", "sender_name", "sender_email",
            "sender_role", "text", "image", "created_at",
        ]
        read_only_fields = ["id", "sender", "thread", "created_at"]


class ChatThreadSerializer(serializers.ModelSerializer):
    messages = ChatMessageSerializer(many=True, read_only=True)
    customer_name = serializers.CharField(source="customer.full_name", read_only=True)
    customer_email = serializers.EmailField(source="customer.email", read_only=True)
    manager_name = serializers.CharField(
        source="assigned_manager.full_name", read_only=True
    )
    order_id = serializers.UUIDField(source="refund.order.id", read_only=True)
    status_display = serializers.CharField(
        source="get_status_display", read_only=True
    )

    class Meta:
        model = ChatThread
        fields = [
            "id", "refund", "order_id", "customer", "customer_name",
            "customer_email", "assigned_manager", "manager_name",
            "status", "status_display",
            "created_at", "updated_at", "messages",
        ]
        read_only_fields = [
            "id", "customer", "assigned_manager", "status",
            "created_at", "updated_at",
        ]


# ============================================================
# REFUND
# ============================================================
class RefundSerializer(serializers.ModelSerializer):
    ALLOWED_REASON_TYPES = ["unfunctional", "wrong_item"]

    order_id = serializers.UUIDField(source="order.id", read_only=True)
    user_email = serializers.EmailField(source="user.email", read_only=True)
    proof_image = serializers.ImageField(read_only=True)
    reason_type_display = serializers.CharField(
        source="get_reason_type_display", read_only=True
    )
    has_chat = serializers.SerializerMethodField()
    chat_status = serializers.SerializerMethodField()

    class Meta:
        model = Refund
        fields = [
            "id", "order_id", "user_email",
            "reason", "reason_type", "reason_type_display",
            "amount", "status", "review_note",
            "proof_image", "created_at",
            "has_chat", "chat_status",
        ]
        read_only_fields = [
            "status", "review_note", "created_at",
            "has_chat", "chat_status",
        ]

    def validate_reason_type(self, value):
        if value not in self.ALLOWED_REASON_TYPES:
            raise serializers.ValidationError(
                "Refund reason must be 'unfunctional' or 'wrong_item'. "
                "Physical damage is not a valid refund reason."
            )
        return value

    def get_has_chat(self, obj):
        return hasattr(obj, "chat")

    def get_chat_status(self, obj):
        if not hasattr(obj, "chat"):
            return None
        return obj.chat.status


# ============================================================
# ORDER
# ============================================================
class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    status_display = serializers.CharField(
        source="get_status_display", read_only=True
    )
    user_email = serializers.EmailField(source="user.email", read_only=True)

    delivered_at = serializers.DateTimeField(read_only=True)
    confirmed_by_customer = serializers.BooleanField(read_only=True)
    delivery_condition = serializers.CharField(read_only=True)
    delivery_condition_display = serializers.CharField(
        source="get_delivery_condition_display", read_only=True
    )
    delivery_condition_note = serializers.CharField(read_only=True)

    warranty_expires_at = serializers.DateTimeField(read_only=True)
    warranty_active = serializers.BooleanField(read_only=True)

    refund = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            "id", "status", "status_display",
            "full_name", "phone", "shipping_address", "note",
            "user_email",
            "total_amount", "chapa_checkout_url",
            "created_at", "paid_at",
            "delivered_at", "confirmed_by_customer",
            "delivery_condition", "delivery_condition_display",
            "delivery_condition_note",
            "warranty_expires_at", "warranty_active",
            "items", "refund",
        ]

    def get_refund(self, obj):
        r = obj.refunds.order_by("-created_at").first()
        return RefundSerializer(r, context=self.context).data if r else None