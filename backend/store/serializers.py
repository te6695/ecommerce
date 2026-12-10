from rest_framework import serializers
from django.utils.text import slugify
from django.utils.translation import get_language
import re

from .models import (
    Category, Product, ProductImage, Inventory, Review,
    CartItem, Order, OrderItem, Refund,
    ChatThread, ChatMessage, ProductMedia,
)
from decimal import Decimal
from .models import ProductAdvertisement, ProductTimeDiscount


# ============================================================
# CATEGORIES
# ============================================================

class CategorySerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    description = serializers.SerializerMethodField()

    class Meta:
        model = Category
        fields = [
            "id", "name", "name_am", "slug", "description",
            "description_am", "image", "is_active",
        ]

    def get_name(self, obj):
        lang = get_language()
        return obj.name_am if lang == "am" and obj.name_am else obj.name

    def get_description(self, obj):
        lang = get_language()
        return (
            obj.description_am
            if lang == "am" and obj.description_am
            else obj.description
        )


class CategoryWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = [
            "id", "name", "name_am", "slug", "description",
            "description_am", "image", "is_active",
        ]
        read_only_fields = ["id", "slug"]

    def validate_name(self, value):
        qs = Category.objects.filter(name__iexact=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError(
                "A category with this name already exists."
            )
        return value

    def create(self, validated_data):
        if not validated_data.get("slug"):
            validated_data["slug"] = slugify(validated_data["name"])
        return super().create(validated_data)


# ============================================================
# PRODUCT MEDIA (overlay image / video)
# ============================================================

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
            "image",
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
                        {
                            "file": (
                                f"Unsupported image format: .{ext}. "
                                f"Allowed: {sorted(self.IMAGE_EXTENSIONS)}"
                            )
                        }
                    )
                if f.size > self.MAX_IMAGE_MB * 1024 * 1024:
                    raise serializers.ValidationError(
                        {"file": f"Image too large (max {self.MAX_IMAGE_MB} MB)."}
                    )
            elif media_type == "video":
                if ext not in self.VIDEO_EXTENSIONS:
                    raise serializers.ValidationError(
                        {
                            "file": (
                                f"Unsupported video format: .{ext}. "
                                f"Allowed: {sorted(self.VIDEO_EXTENSIONS)}"
                            )
                        }
                    )
                if f.size > self.MAX_VIDEO_MB * 1024 * 1024:
                    raise serializers.ValidationError(
                        {"file": f"Video too large (max {self.MAX_VIDEO_MB} MB)."}
                    )
            else:
                raise serializers.ValidationError(
                    {"media_type": "Must be 'image' or 'video'."}
                )

        if attrs.get("is_overlay") and media_type == "video":
            raise serializers.ValidationError(
                {"is_overlay": "Video cannot be used as overlay."}
            )

        # overlay coordinate sanity check
        for coord in ("overlay_x", "overlay_y", "overlay_width"):
            v = attrs.get(coord)
            if v is not None and not (0 <= v <= 1):
                raise serializers.ValidationError(
                    {coord: "Must be between 0 and 1."}
                )

        return attrs


# ============================================================
# PRODUCT IMAGES  (one image = one color/size with own stock)
# ============================================================

class ProductImageSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()
    is_low = serializers.BooleanField(read_only=True)
    availability = serializers.CharField(read_only=True)

    class Meta:
        model = ProductImage
        fields = [
            "id", "image", "url", "alt_text", "is_primary", "order",
            "color", "color_hex", "size", "sku",
            "stock", "reorder_level", "is_low", "availability",
        ]
        read_only_fields = ["id", "url", "is_low", "availability"]

    def get_url(self, obj):
        if not obj.image:
            return None
        request = self.context.get("request")
        url = obj.image.url
        return request.build_absolute_uri(url) if request else url


class ProductImageWriteSerializer(serializers.ModelSerializer):
    image = serializers.ImageField(required=False)
    stock = serializers.IntegerField(required=False, min_value=0)
    reorder_level = serializers.IntegerField(required=False, min_value=0)
    color_hex = serializers.CharField(required=False, allow_blank=True, allow_null=True, default="")

    class Meta:
        model = ProductImage
        fields = [
            "id", "image", "alt_text", "is_primary", "order",
            "color", "color_hex", "size", "sku", "stock", "reorder_level",
        ]
        read_only_fields = ["id"]

    def validate_color_hex(self, value):
        if value and not re.fullmatch(r"#[0-9A-Fa-f]{6}", value):
            raise serializers.ValidationError(
                "Must be a hex color like #RRGGBB."
            )
        return value.lower() if value else ""

    def validate(self, attrs):
        if self.instance is None and not attrs.get("image"):
            raise serializers.ValidationError({"image": "Image is required."})
        return attrs
# ============================================================
# PRODUCT (LIST)
# ============================================================

class ProductListSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    description = serializers.SerializerMethodField()
    category = serializers.SerializerMethodField()
    category_slug = serializers.CharField(source="category.slug", read_only=True)
    primary_image = serializers.SerializerMethodField()
    stock = serializers.SerializerMethodField()
    current_price = serializers.DecimalField(
        max_digits=10, decimal_places=2, read_only=True
    )
    average_rating = serializers.SerializerMethodField()
    availability = serializers.SerializerMethodField()
    live_discount = serializers.SerializerMethodField()
    class Meta:
        model = Product
        fields = [
            "id", "name", "slug", "description", "price", "discount_price",
            "current_price", "category", "category_slug", "brand", "tags",
            "primary_image", "average_rating", "availability",
            "is_active", "stock",
            "live_discount",
        ]
    def get_live_discount(self, obj):
        disc = obj.active_time_discount()
        if not disc:
            return None
        base = obj.discount_price or obj.price
        return {
            "percent_off": str(disc.percent_off),
            "discounted_price": str(disc.discounted_price(Decimal(base))),
            "ends_at": disc.ends_at.isoformat(),
        }

    def get_name(self, obj):
        lang = get_language()
        return obj.name_am if lang == "am" and obj.name_am else obj.name

    def get_description(self, obj):
        lang = get_language()
        return (
            obj.description_am
            if lang == "am" and obj.description_am
            else obj.description
        )

    def get_category(self, obj):
        if not obj.category:
            return None
        lang = get_language()
        return (
            obj.category.name_am
            if lang == "am" and obj.category.name_am
            else obj.category.name
        )

    def get_stock(self, obj):
        # Aggregate across all per-color images
        total = sum(img.stock for img in obj.images.all())
        if total > 0:
            return total
        inv = getattr(obj, "inventory", None)
        return inv.stock if inv else 0

    def _inv(self, obj):
        return getattr(obj, "inventory", None)

    def get_primary_image(self, obj):
        # prefer dedicated media primary
        media = obj.media.filter(media_type="image", is_primary=True).first()
        if media and media.file:
            request = self.context.get("request")
            url = media.file.url
            return request.build_absolute_uri(url) if request else url

        # fall back to per-color image primary / first
        img = obj.images.filter(is_primary=True).first() or obj.images.first()
        if not img or not img.image:
            return None
        request = self.context.get("request")
        url = img.image.url
        return request.build_absolute_uri(url) if request else url

    def get_average_rating(self, obj):
        return obj.average_rating

    def get_availability(self, obj):
        total = self.get_stock(obj)

        reorder_vals = [img.reorder_level for img in obj.images.all()]
        inv = self._inv(obj)
        reorder = (
            max(reorder_vals)
            if reorder_vals
            else (inv.reorder_level if inv else 0)
        )

        if total == 0:
            state = "out"
        elif total <= reorder:
            state = "low"
        else:
            state = "in"

        return {
            "state": state,
            "stock": total,
            "reorder_level": reorder,
            "can_buy": total > 0,
        }


# ============================================================
# PRODUCT (DETAIL)  — includes images[] + media[]
# ============================================================

class ProductDetailSerializer(ProductListSerializer):
    images = ProductImageSerializer(many=True, read_only=True)
    media = ProductMediaSerializer(many=True, read_only=True)
    name_am = serializers.CharField(read_only=True)
    description_am = serializers.CharField(read_only=True)
    live_discount = serializers.SerializerMethodField()
    class Meta(ProductListSerializer.Meta):
        fields = ProductListSerializer.Meta.fields + [
            "images", "media", "created_at", "name_am", "description_am","live_discount"
        ]
    def get_live_discount(self, obj):
        disc = obj.active_time_discount()
        if not disc:
            return None
        base = obj.discount_price or obj.price
        return {
            "percent_off": str(disc.percent_off),
            "discounted_price": str(disc.discounted_price(Decimal(base))),
            "ends_at": disc.ends_at.isoformat(),
        }


# ============================================================
# PRODUCT (WRITE)
# ============================================================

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
        Inventory.objects.create(
            product=product, stock=stock, reorder_level=reorder
        )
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


# ============================================================
# INVENTORY  (fallback stock + aggregate)
# ============================================================

class InventorySerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source="product.name", read_only=True)
    product_slug = serializers.CharField(source="product.slug", read_only=True)
    is_low = serializers.BooleanField(read_only=True)
    total_image_stock = serializers.SerializerMethodField()
    image_count = serializers.SerializerMethodField()

    class Meta:
        model = Inventory
        fields = [
            "id", "product", "product_name", "product_slug",
            "stock", "reorder_level", "is_low",
            "total_image_stock", "image_count", "updated_at",
        ]
        read_only_fields = [
            "id", "updated_at", "product_name", "product_slug",
            "is_low", "total_image_stock", "image_count",
        ]

    def get_total_image_stock(self, obj):
        return sum(img.stock for img in obj.product.images.all())

    def get_image_count(self, obj):
        return obj.product.images.count()


# ============================================================
# REVIEW
# ============================================================

class ReviewSerializer(serializers.ModelSerializer):
    user_email = serializers.EmailField(source="user.email", read_only=True)
    user_name = serializers.CharField(source="user.full_name", read_only=True)

    class Meta:
        model = Review
        fields = [
            "id", "rating", "comment", "created_at",
            "user_email", "user_name",
        ]


# ============================================================
# CART
# ============================================================

class CartItemSerializer(serializers.ModelSerializer):
    product_id = serializers.UUIDField(source="product.id", read_only=True)
    product_slug = serializers.CharField(source="product.slug", read_only=True)
    product_name = serializers.SerializerMethodField()
    image_id = serializers.UUIDField(source="image.id", read_only=True, allow_null=True)
    image_url = serializers.SerializerMethodField()
    color = serializers.CharField(source="image.color", read_only=True, default="")
    color_hex = serializers.CharField(
        source="image.color_hex", read_only=True, default=""
    )
    size = serializers.CharField(source="image.size", read_only=True, default="")
    unit_price = serializers.SerializerMethodField()
    subtotal = serializers.DecimalField(
        max_digits=12, decimal_places=2, read_only=True
    )
    stock = serializers.IntegerField(read_only=True)
    availability = serializers.SerializerMethodField()

    class Meta:
        model = CartItem
        fields = [
            "id", "product_id", "product_slug", "product_name",
            "image_id", "image_url", "color", "color_hex", "size",
            "unit_price", "quantity", "subtotal", "stock", "availability",
        ]
    def get_unit_price(self, obj):
        if not obj.product:
            return "0.00"
        
        # Check for active time-limited discount
        disc = obj.product.active_time_discount()
        if disc:
            base = obj.product.discount_price or obj.product.price
            return str(disc.discounted_price(Decimal(base)))
            
        return str(obj.product.current_price)
    def get_product_name(self, obj):
        lang = get_language()
        return (
            obj.product.name_am
            if lang == "am" and obj.product.name_am
            else obj.product.name
        )

    def get_image_url(self, obj):
        if not obj.image or not obj.image.image:
            return None
        request = self.context.get("request")
        url = obj.image.image.url
        return request.build_absolute_uri(url) if request else url

    def get_availability(self, obj):
        s = obj.stock
        if s == 0:
            return "out"
        if obj.image and s <= obj.image.reorder_level:
            return "low"
        return "in"


# ============================================================
# ORDER
# ============================================================

class OrderItemSerializer(serializers.ModelSerializer):
    subtotal = serializers.DecimalField(
        max_digits=12, decimal_places=2, read_only=True
    )

    class Meta:
        model = OrderItem
        fields = [
            "id", "product_name", "product_image_url",
            "color", "color_hex", "size",
            "unit_price", "quantity", "subtotal",
        ]

class OrderSerializer(serializers.ModelSerializer):
    delivery_zone_name = serializers.SerializerMethodField()
    items = OrderItemSerializer(many=True, read_only=True)
    shipped_by_name = serializers.CharField(source="shipped_by.full_name", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    warranty_active = serializers.BooleanField(read_only=True)
    
    # ✅ FIX: Use SerializerMethodField to fetch the refund safely
    refund = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            "id",
            "status",
            "status_display",
            "user",
            "full_name",
            "phone",
            "shipping_address",
            "note",
            "total_amount",
            "chapa_tx_ref",
            "chapa_checkout_url",
            "payment_reference",
            "created_at",
            "paid_at",
            "updated_at",
            "delivered_at",
            "confirmed_by_customer",
            "warranty_expires_at",
            "warranty_active",          
            "delivery_condition",
            "delivery_condition_note",
            "is_hidden_by_customer",
            "items",
            "delivery_latitude",
            "delivery_longitude",
            "delivery_zone_name",
            "delivery_fee",
            "shipped_by_name",
            "refund", # Now valid because it's defined above
        ]

    def get_delivery_zone_name(self, obj):
        return obj.delivery_zone.name if obj.delivery_zone else None

    def get_refund(self, obj):
        # Safely fetch the latest refund for this order.
        # This avoids the "Field name is not valid" error.
        # Assuming the related_name is 'refunds' based on your views.py
        latest_refund = obj.refunds.order_by('-created_at').first()
        
        if latest_refund:
            return RefundSerializer(latest_refund, context=self.context).data
        
        return None
class RefundSerializer(serializers.ModelSerializer):
    ALLOWED_REASON_TYPES = ["unfunctional", "wrong_item", "damaged"]

    order_id = serializers.UUIDField(source="order.id", read_only=True)
    user_email = serializers.EmailField(source="user.email", read_only=True)
    proof_image = serializers.FileField(read_only=True)
    payment_proof = serializers.FileField(read_only=True)
    reason_type_display = serializers.CharField(
        source="get_reason_type_display", read_only=True
    )
    resolution_type_display = serializers.CharField(
        source="get_resolution_type_display", read_only=True
    )
    has_chat = serializers.SerializerMethodField()
    chat_status = serializers.SerializerMethodField()

    # Proxied from the linked Order model
    return_pickup_verified = serializers.SerializerMethodField()
    store_received = serializers.SerializerMethodField()
    replacement_dispatched = serializers.SerializerMethodField()

    class Meta:
        model = Refund
        fields = [
            # identity
            "id",
            "order_id",
            "user_email",
            # core
            "status",
            "reason",
            "reason_type",
            "reason_type_display",
            "resolution_type",
            "resolution_type_display",
            "amount",
            "review_note",
            "proof_image",
            "created_at",
            # chat
            "has_chat",
            "chat_status",
            # money refund
            "payment_reference",
            "payment_proof",
            "customer_confirmed",
            # replacement
            "replacement_tracking_no",
            "replacement_condition",
            "customer_confirmed_replacement",
            # progress proxies
            "return_pickup_verified",
            "store_received",
            "replacement_dispatched",
        ]

    def validate_reason_type(self, value):
        if value not in self.ALLOWED_REASON_TYPES:
            raise serializers.ValidationError(
                "Refund reason must be 'unfunctional', 'wrong_item', or 'damaged'."
            )
        return value

    def get_has_chat(self, obj):
        # Check using the correct related_name.
        # If you are not sure, we can fall back to checking if any ChatThread exists for this refund.
        # 1. Try "chat" (if related_name="chat")
        # 2. Try "chatthread" (if related_name="chatthread")
        # 3. Try reverse query: ChatThread.objects.filter(refund=obj).exists()
        if hasattr(obj, "chat"):
            return True
        if hasattr(obj, "chatthread"):
            return True
        # Absolute fallback, import inside to avoid circular imports if necessary
        from .models import ChatThread 
        return ChatThread.objects.filter(refund=obj).exists()

    def get_chat_status(self, obj):
        # Same logic, but return the actual status string
        if hasattr(obj, "chat"):
            return obj.chat.status
        if hasattr(obj, "chatthread"):
            return obj.chatthread.status
        
        from .models import ChatThread
        thread = ChatThread.objects.filter(refund=obj).first()
        return thread.status if thread else None

    def get_return_pickup_verified(self, obj):
        return obj.order.status in (
            "returning_to_store", "returned_to_store", "shipped", "delivered"
        )

    def get_store_received(self, obj):
        return obj.order.status in (
            "returned_to_store", "shipped", "delivered"
        )

    def get_replacement_dispatched(self, obj):
        return (
            obj.resolution_type == "replacement"
            and obj.order.status in ("shipped", "delivered")
        )
# ============================================================
# CHAT
# ============================================================

class ChatMessageSerializer(serializers.ModelSerializer):
    sender_name = serializers.CharField(source="sender.full_name", read_only=True)
    sender_email = serializers.EmailField(source="sender.email", read_only=True)
    sender_role = serializers.CharField(source="sender.role.name", read_only=True)
    image = serializers.FileField(read_only=True)

    class Meta:
        model = ChatMessage
        fields = [
            "id", "thread", "sender", "sender_name",
            "sender_email", "sender_role", "text", "image", "created_at",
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
            "id", "refund", "order_id",
            "customer", "customer_name", "customer_email",
            "assigned_manager", "manager_name",
            "status", "status_display", "created_at", "updated_at",
            "messages",
        ]
        read_only_fields = [
            "id", "customer", "assigned_manager",
            "status", "created_at", "updated_at",
        ]

# store/serializers.py

class ProductAdvertisementSerializer(serializers.ModelSerializer):
    product_slug = serializers.CharField(source="product.slug", read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)
    product_image = serializers.SerializerMethodField()
    is_live = serializers.BooleanField(read_only=True)
    
    # Make sure these are read_only so they don't interfere with saving
    discount_percent = serializers.CharField(source="discount.percent_off", read_only=True, allow_null=True)
    discount_price = serializers.SerializerMethodField()

    class Meta:
        model = ProductAdvertisement
        fields = [
            "id", "product", "product_slug", "product_name", "product_image",
            "placement", "title", "subtitle", "banner_image", "priority",
            "is_active", "is_live", "starts_at", "ends_at", "created_at",
            "discount", "discount_percent", "discount_price"
        ]
        read_only_fields = [
            "id", "created_at", "product_slug", "product_name",
            "product_image", "is_live", "discount_percent", "discount_price"
        ]
        # This forces Django to accept partial dates properly
        extra_kwargs = {
            'starts_at': {'required': False},
            'ends_at': {'required': False},
        }

    def get_product_image(self, obj):
        primary = (
            obj.product.images.filter(is_primary=True).first()
            or obj.product.images.first()
        )
        if primary and primary.image:
            request = self.context.get("request")
            return request.build_absolute_uri(primary.image.url) if request else primary.image.url
        return None
        
    def get_discount_price(self, obj):
        if obj.discount and obj.discount.is_live:
            base = obj.product.discount_price or obj.product.price
            return str(obj.discount.discounted_price(Decimal(base)))
        return None


class ProductTimeDiscountSerializer(serializers.ModelSerializer):
    product_slug = serializers.CharField(source="product.slug", read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)
    is_live = serializers.BooleanField(read_only=True)
    
    # Make these read-only to prevent validation crashes
    original_price = serializers.SerializerMethodField()
    discounted_price = serializers.SerializerMethodField()

    class Meta:
        model = ProductTimeDiscount
        fields = [
            "id", "product", "product_slug", "product_name", "percent_off",
            "starts_at", "ends_at", "is_active", "is_live",
            "original_price", "discounted_price", "created_at",
        ]
        read_only_fields = [
            "id", "created_at", "product_slug", "product_name", "is_live",
            "original_price", "discounted_price",
        ]
        extra_kwargs = {
            'starts_at': {'required': False},
            'ends_at': {'required': False},
        }

    def get_original_price(self, obj):
        return str(obj.product.discount_price or obj.product.price)

    def get_discounted_price(self, obj):
        base = obj.product.discount_price or obj.product.price
        return str(obj.discounted_price(Decimal(base)))