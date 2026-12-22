from django.db import models
from django.core.validators import MinValueValidator, MaxValueValidator
from django.conf import settings
import uuid
import imagehash
from PIL import Image
from django.db.models.signals import post_save
from django.dispatch import receiver
import requests
from io import BytesIO
from decimal import Decimal, ROUND_HALF_UP
from django.utils import timezone
from django.db import transaction
from django.utils.crypto import get_random_string
# ============================================================
# CATEGORY
# ============================================================
class Category(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=120, unique=True)
    slug = models.SlugField(max_length=140, unique=True)
    description = models.TextField(blank=True)
    name_am = models.CharField(max_length=255, blank=True, default="")
    description_am = models.TextField(blank=True, default="")
    image = models.ImageField(upload_to="categories/", null=True, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]
        verbose_name_plural = "Categories"

    def __str__(self):
        return self.name


# ============================================================
# PRODUCT
# ============================================================
class Product(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=200)
    slug = models.SlugField(max_length=220, unique=True)
    description = models.TextField(blank=True)
    name_am = models.CharField(max_length=255, blank=True, default="")
    description_am = models.TextField(blank=True, default="")
    category = models.ForeignKey(
        Category, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="products",
    )

    price = models.DecimalField(
        max_digits=10, decimal_places=2,
        validators=[MinValueValidator(0)],
    )
    discount_price = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True,
        validators=[MinValueValidator(0)],
    )

    brand = models.CharField(max_length=120, blank=True)
    tags = models.CharField(
        max_length=255, blank=True,
        help_text="Comma-separated keywords for search.",
    )

    # --- visual search hash ---
    image_hash = models.CharField(
        max_length=64, blank=True, null=True, db_index=True,
        help_text="Perceptual hash for visual search",
    )
    SOURCE_CHOICES = [
        ("manual", "Manually added"),
        ("supplier", "Purchased from supplier"),
    ]
    source = models.CharField(
        max_length=20,
        choices=SOURCE_CHOICES,
        default="manual",
        db_index=True,
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.name

    @property
    def current_price(self):
        return self.discount_price or self.price

    @property
    def average_rating(self):
        agg = self.reviews.aggregate(avg=models.Avg("rating"), count=models.Count("id"))
        return {
            "average": round(agg["avg"] or 0, 2),
            "count": agg["count"] or 0,
        }

    @property
    def total_image_stock(self):
        """Aggregate stock across all per-color images (used by manager table)."""
        return sum(img.stock for img in self.images.all())

    def generate_image_hash(self):
        """
        Uses the primary image (falls back to first image / media) to compute
        a perceptual hash for visual search. Same preprocessing as the search
        endpoint so hashes are comparable.
        """
        media = self.media.filter(media_type="image", is_primary=True).first()
        img_field = media.file if media else None

        if not img_field:
            img = self.images.filter(is_primary=True).first() or self.images.first()
            img_field = img.image if img else None

        if not img_field:
            print(f"No image for {self.name}; cannot hash.")
            return

        try:
            if hasattr(img_field, "url") and str(img_field.url).startswith("http"):
                response = requests.get(img_field.url, timeout=10)
                response.raise_for_status()
                img = Image.open(BytesIO(response.content)).convert("RGB")
            else:
                with img_field.open("rb") as f:
                    img = Image.open(f).convert("RGB")

            hash_val = str(imagehash.phash(img))

            if self.image_hash != hash_val:
                Product.objects.filter(pk=self.pk).update(image_hash=hash_val)
                self.image_hash = hash_val
                print(f"Hashed {self.name}: {hash_val}")
        except Exception as e:
            print(f"Failed to hash image for {self.name}: {e}")
    def active_time_discount(self):
        now = timezone.now()
        return self.time_discounts.filter(
            is_active=True,
            starts_at__lte=now,
            ends_at__gte=now,
        ).first()

# ============================================================
# PRODUCT IMAGE — ONE IMAGE = ONE COLOR/SIZE OPTION WITH OWN STOCK
# ============================================================
class ProductImage(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    product = models.ForeignKey(
        Product, on_delete=models.CASCADE, related_name="images"
    )
    image = models.ImageField(upload_to="products/")
    alt_text = models.CharField(max_length=200, blank=True)
    is_primary = models.BooleanField(default=False)
    order = models.PositiveIntegerField(default=0)

    # --- per-color / per-size data ---
    color = models.CharField(max_length=60, blank=True, default="")
    color_hex = models.CharField(max_length=7, blank=True, default="")
    size = models.CharField(max_length=40, blank=True, default="")
    sku = models.CharField(max_length=120, blank=True, default="")
    stock = models.PositiveIntegerField(default=0)
    reorder_level = models.PositiveIntegerField(default=5)

    class Meta:
        ordering = ["-is_primary", "order", "id"]

    def __str__(self):
        label = " / ".join(p for p in (self.color, self.size) if p) or "default"
        return f"{self.product.name} — {label}"

    @property
    def is_low(self):
        """True only when stock is positive but at/below reorder level."""
        return 0 < self.stock <= self.reorder_level

    @property
    def availability(self):
        if self.stock == 0:
            return "out"
        if self.stock <= self.reorder_level:
            return "low"
        return "in"

class ProductMedia(models.Model):
    """Extra gallery media: front/back overlay images and video previews."""
    MEDIA_TYPES = [("image", "Image"), ("video", "Video")]
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    product = models.ForeignKey(
        Product, on_delete=models.CASCADE, related_name="media"
    )
    # NEW: Link this media (e.g. overlay) to a specific color image
    image = models.ForeignKey(
        ProductImage, on_delete=models.CASCADE, null=True, blank=True,
        related_name="media_overlays",
        help_text="If set, this overlay only shows for this specific color image."
    )
    media_type = models.CharField(max_length=10, choices=MEDIA_TYPES, default="image")
    file = models.FileField(upload_to="product_media/")
    alt_text = models.CharField(max_length=200, blank=True)
    is_overlay = models.BooleanField(default=False)
    overlay_x = models.FloatField(default=0.82)
    overlay_y = models.FloatField(default=0.08)
    overlay_width = models.FloatField(default=0.16)
    is_primary = models.BooleanField(default=False)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["-is_primary", "order", "id"]

# ============================================================
# IMAGE HASH SIGNAL — only regenerate when the actual image changed
# ============================================================
@receiver(post_save, sender=ProductImage)
@receiver(post_save, sender=ProductMedia)
def update_product_image_hash(sender, instance, **kwargs):
    """
    Recalculate the product's perceptual hash only when the image file or
    primary flag changes — not on stock/color/reorder edits.
    """
    update_fields = kwargs.get("update_fields")

    # Skip if the update didn't touch the image or primary flag
    if update_fields is not None:
        if "image" not in update_fields and "is_primary" not in update_fields:
            return

    if instance.product and (
        getattr(instance, "is_primary", False) or sender == ProductImage
    ):
        instance.product.generate_image_hash()


# ============================================================
# INVENTORY — FALLBACK STOCK FOR PRODUCTS WITHOUT COLOR IMAGES
# ============================================================
class Inventory(models.Model):
    """
    Fallback stock for a product that has no per-color images.
    Products with color images keep their stock on ProductImage rows.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    product = models.OneToOneField(
        Product, on_delete=models.CASCADE, related_name="inventory"
    )
    stock = models.PositiveIntegerField(default=0)
    reorder_level = models.PositiveIntegerField(default=5)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.product.name} — {self.stock} in stock"

    @property
    def is_low(self):
        return 0 < self.stock <= self.reorder_level


# ============================================================
# REVIEW
# ============================================================
class Review(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    product = models.ForeignKey(
        Product, on_delete=models.CASCADE, related_name="reviews"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
        related_name="reviews",
    )
    rating = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(5)]
    )
    comment = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("product", "user")
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.product.name} — {self.rating}★ by {self.user.email}"


# ============================================================
# CART
# ============================================================
class Cart(models.Model):
    """One cart per user. Guests use localStorage only."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="cart",
    )
    updated_at = models.DateTimeField(auto_now=True)


class CartItem(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    cart = models.ForeignKey(Cart, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(Product, on_delete=models.CASCADE)
    # which color/size image was selected (NULL → fall back to product inventory)
    image = models.ForeignKey(
        ProductImage, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="cart_items",
    )
    quantity = models.PositiveIntegerField(default=1)
    added_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("cart", "product", "image")

    @property
    def unit_price(self):
        return self.product.current_price

    @property
    def subtotal(self):
        return self.unit_price * self.quantity

    @property
    def stock(self):
        if self.image:
            return self.image.stock
        inv = getattr(self.product, "inventory", None)
        return inv.stock if inv else 0


# ============================================================
# ORDER
# ============================================================
class Order(models.Model):
    STATUS_CHOICES = [
        ("pending", "Pending payment"),
        ("paid", "Paid"),
        ("processing", "Packed / Ready"),
        ("shipped", "Shipped"),
        ("delivered", "Delivered"),
        ("canceled", "Canceled"),
        ("refund_requested", "Refund requested"),
        ("refund_approved", "Refund Approved - Awaiting Pickup"),
        ("returning_to_store", "Returning to Store"),
        ("returned_to_store", "Returned to Store"),
        ("replacement_ready", "Replacement Packed / Ready for Pickup"), # NEW
        ("refunded", "Refunded"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="orders",
    )
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default="pending")

    full_name = models.CharField(max_length=150)
    phone = models.CharField(max_length=30)
    shipping_address = models.TextField()
    note = models.TextField(blank=True)
        # --- delivery location (from locations app) ---
    delivery_zone = models.ForeignKey(
        "locations.DeliveryZone",
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name="orders",
    )
    delivery_fee = models.DecimalField(
        max_digits=10, decimal_places=2, default=0
    )
    delivery_latitude = models.FloatField(null=True, blank=True)
    delivery_longitude = models.FloatField(null=True, blank=True)

    total_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)

    # Chapa info
    chapa_tx_ref = models.CharField(max_length=120, blank=True)
    chapa_checkout_url = models.URLField(blank=True)
    payment_reference = models.CharField(max_length=120, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    # Customer-confirmed delivery
    delivered_at = models.DateTimeField(null=True, blank=True)
    confirmed_by_customer = models.BooleanField(default=False)
     
    # Warranty expiry
    warranty_expires_at = models.DateTimeField(null=True, blank=True)

    delivery_condition = models.CharField(
        max_length=20,
        choices=[
            ("ok", "Received in good condition"),
            ("damaged", "Received but physically damaged"),
        ],
        default="ok",
    )
    delivery_condition_note = models.TextField(blank=True)
    is_hidden_by_customer = models.BooleanField(default=False)
    
    shipped_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="shipped_orders",
        help_text="Shipper who scanned and took the order"
    )
    return_pickup_scanned_at = models.DateTimeField(null=True, blank=True)
    return_received_at = models.DateTimeField(null=True, blank=True)

    # NEW: replacement dispatch/delivery tracking
    replacement_dispatched_at = models.DateTimeField(null=True, blank=True)
    replacement_delivered_at = models.DateTimeField(null=True, blank=True)

    replacement_shipped_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name="replacement_shipped_orders",
        help_text="Shipper who delivered the replacement product",
    )

    @property
    def warranty_active(self):
        if not self.warranty_expires_at:
            return False
        
        return timezone.now() <= self.warranty_expires_at

    @property
    def warranty_hours(self):
        """Electronics category → 1 week; everything else → 24 hours."""
        categories = {
            item.product.category.slug
            for item in self.items.select_related("product__category")
            if item.product and item.product.category
        }
        if "electronics" in categories:
            return 24 * 7
        return 24

    class Meta:
        ordering = ["-created_at"]


class OrderItem(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(Product, on_delete=models.SET_NULL, null=True)

    # snapshot of the color/size that was actually purchased
    image = models.ForeignKey(
        ProductImage, on_delete=models.SET_NULL, null=True, blank=True,
    )
    product_image_url = models.URLField(blank=True, default="")
    color = models.CharField(max_length=60, blank=True, default="")
    color_hex = models.CharField(max_length=7, blank=True, default="")
    size = models.CharField(max_length=40, blank=True, default="")

    product_name = models.CharField(max_length=200)
    unit_price = models.DecimalField(max_digits=12, decimal_places=2)
    quantity = models.PositiveIntegerField(default=1)

    @property
    def subtotal(self):
        return self.unit_price * self.quantity


class Refund(models.Model):
    # Reverted back to proper Refund statuses
    STATUS_CHOICES = [
        ("requested", "Requested"),
        ("approved", "Approved"),
        ("rejected", "Rejected"),
        ("paid", "Resolved / Paid"),
    ]
    REASON_TYPE_CHOICES = [
        ("unfunctional", "Product is unfunctional / does not work"),
        ("wrong_item", "Product ordered is not what was delivered"),
        ("damaged", "Product arrived damaged"),
    ]
    RESOLUTION_CHOICES = [
        ("refund_amount", "Money Refund"),
        ("replacement", "Product Replacement"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="refunds")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)

    reason = models.TextField()
    reason_type = models.CharField(
        max_length=30, choices=REASON_TYPE_CHOICES, default="unfunctional"
    )
    resolution_type = models.CharField(
        max_length=20, choices=RESOLUTION_CHOICES, default="refund_amount"
    )

    amount = models.DecimalField(max_digits=12, decimal_places=2)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="requested")
    review_note = models.TextField(blank=True)
    proof_image = models.FileField(upload_to="refunds/", null=True, blank=True)

    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name="reviewed_refunds",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)

    # --- MONEY REFUND FIELDS ---
    payment_reference = models.CharField(max_length=150, blank=True, default="", help_text="Bank/Telebirr Tx ID")
    payment_proof = models.FileField(upload_to="refund_proofs/", null=True, blank=True, help_text="Screenshot of transfer")
    customer_confirmed = models.BooleanField(default=False, help_text="Customer confirmed they received the money")
    customer_confirmed_at = models.DateTimeField(null=True, blank=True)

    # --- RETURN LEG (customer → store) ---
    return_pickup_verified = models.BooleanField(default=False)
    return_pickup_verified_at = models.DateTimeField(null=True, blank=True)
    store_received = models.BooleanField(default=False)
    store_received_at = models.DateTimeField(null=True, blank=True)

    # --- DISPATCH LEG (store → customer) ---   ← NEW
    dispatch_pickup_verified = models.BooleanField(default=False)
    dispatch_pickup_verified_at = models.DateTimeField(null=True, blank=True)

    # --- REPLACEMENT FIELDS ---
    replacement_tracking_no = models.CharField(max_length=150, blank=True, default="")
    replacement_dispatched = models.BooleanField(default=False)
    replacement_dispatched_at = models.DateTimeField(null=True, blank=True)
    replacement_condition = models.CharField(
        max_length=20,
        choices=[("ok", "Received OK"), ("damaged", "Damaged again")],
        blank=True,
        default=""
    )
    customer_confirmed_replacement = models.BooleanField(default=False)
    customer_confirmed_replacement_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"Refund #{str(self.id)[:8]} - {self.get_resolution_type_display()}"
# ============================================================
# CHAT
# ============================================================
class ChatThread(models.Model):
    STATUS_CHOICES = [
        ("queued", "Queued — waiting for a manager"),
        ("active", "Active — manager assigned"),
        ("closed", "Closed"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    refund = models.OneToOneField(
        Refund, on_delete=models.CASCADE, related_name="chat"
    )
    customer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="chat_threads",
    )
    assigned_manager = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name="assigned_chats",
    )
    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default="queued"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["created_at"]


class ChatMessage(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    thread = models.ForeignKey(
        ChatThread, on_delete=models.CASCADE, related_name="messages"
    )
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
    )
    text = models.TextField(blank=True)
    image = models.FileField(upload_to="chat_images/", null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    is_read = models.BooleanField(default=False)

    class Meta:
        ordering = ["created_at"]


# ============================================================
# PRODUCT VIEW (browsing history)
# ============================================================
class ProductView(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
        related_name="product_views",
    )
    product = models.ForeignKey(Product, on_delete=models.CASCADE)
    viewed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-viewed_at"]

class ProductAdvertisement(models.Model):
    PLACEMENT_CHOICES = [
        ("home_banner", "Home Banner"),
        ("home_featured", "Home Featured Row"),
        ("category_top", "Top of Category"),
        ("search_boost", "Search Result Boost"),
    ]

    product = models.ForeignKey(
        Product, on_delete=models.CASCADE, related_name="advertisements"
    )
    placement = models.CharField(
        max_length=32, choices=PLACEMENT_CHOICES, default="home_featured"
    )
    title = models.CharField(max_length=200, blank=True)
    subtitle = models.CharField(max_length=300, blank=True)
    banner_image = models.ImageField(upload_to="ads/banners/", null=True, blank=True)
    priority = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()

    created_by = models.ForeignKey(
        "accounts.User", on_delete=models.SET_NULL, null=True, blank=True,
        related_name="created_ads",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    discount = models.ForeignKey(
        "ProductTimeDiscount", 
        on_delete=models.SET_NULL, 
        null=True, 
        blank=True, 
        related_name="advertisements",
        help_text="Optional discount to apply when this ad is clicked."
    )
    class Meta:
        ordering = ["-priority", "-created_at"]
        indexes = [
            models.Index(fields=["placement", "is_active", "starts_at", "ends_at"]),
        ]

    def __str__(self):
        return f"Ad: {self.product.name} ({self.placement})"

    @property
    def is_live(self):
        now = timezone.now()
        return self.is_active and self.starts_at <= now <= self.ends_at


class ProductTimeDiscount(models.Model):
    product = models.ForeignKey(
        Product, on_delete=models.CASCADE, related_name="time_discounts"
    )
    percent_off = models.DecimalField(
        max_digits=5, decimal_places=2,
        help_text="Percentage, e.g. 15.00 = 15% off",
    )
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    is_active = models.BooleanField(default=True)

    created_by = models.ForeignKey(
        "accounts.User", on_delete=models.SET_NULL, null=True, blank=True,
        related_name="created_discounts",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["product", "is_active", "starts_at", "ends_at"]),
        ]

    def __str__(self):
        status = "Live" if self.is_live else "Scheduled/Expired"
        return f"{self.product.name}: {self.percent_off}% off ({status})"

    @property
    def is_live(self):
        if not self.starts_at or not self.ends_at:
            return False
        now = timezone.now()
        return self.is_active and self.starts_at <= now <= self.ends_at

    def discounted_price(self, base_price: Decimal) -> Decimal:
        multiplier = (Decimal("100") - self.percent_off) / Decimal("100")
        return (base_price * multiplier).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )

# ============================================================
# SUPPLIER CONNECTION
# ============================================================
class SupplierConnection(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    supplier_name = models.CharField(max_length=200)
    supplier_id = models.CharField(max_length=120, blank=True, default="")
    api_base_url = models.URLField()
    is_active = models.BooleanField(default=True)

    # API key is read from environment/settings, never stored here.
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["supplier_name"]

    def __str__(self):
        return self.supplier_name


# ============================================================
# SUPPLIER PRODUCT MAPPING
# Links external supplier products to existing buyer products
# ============================================================
class SupplierProduct(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    connection = models.ForeignKey(
        SupplierConnection,
        on_delete=models.CASCADE,
        related_name="products",
    )

    supplier_product_id = models.CharField(max_length=150)
    supplier_variant_id = models.CharField(max_length=150, blank=True, default="")

    supplier_sku = models.CharField(max_length=120, blank=True, default="")
    product_name = models.CharField(max_length=200)
    variant_name = models.CharField(max_length=150, blank=True, default="")
    supplier_category_name = models.CharField(
        max_length=200, blank=True, default=""
    )
    supplier_category_slug = models.CharField(
        max_length=200, blank=True, default=""
    )
    supplier_category_id = models.CharField(
        max_length=150, blank=True, default=""
    )
    description = models.TextField(blank=True)
    image_url = models.URLField(max_length=1000, blank=True, default="")

    wholesale_price = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=0,
        validators=[MinValueValidator(0)],
    )

    supplier_stock = models.PositiveIntegerField(default=0)
    minimum_order_quantity = models.PositiveIntegerField(default=1)

    # Existing local buyer product
    local_product = models.ForeignKey(
        Product,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="supplier_sources",
    )

    # Existing local buyer variant
    local_variant = models.ForeignKey(
        ProductImage,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="supplier_sources",
    )

    is_active = models.BooleanField(default=True)
    last_synced_at = models.DateTimeField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["product_name"]
        constraints = [
            models.UniqueConstraint(
                fields=[
                    "connection",
                    "supplier_product_id",
                    "supplier_variant_id",
                ],
                name="unique_supplier_product_variant_mapping",
            )
        ]

    def __str__(self):
        return f"{self.product_name} ({self.supplier_sku})"


# ============================================================
# SUPPLIER PURCHASE ORDER
# Separate from customer Order
# ============================================================
class SupplierPurchaseOrder(models.Model):

    STATUS_CHOICES = [
        ("draft", "Draft"),
        ("submitted", "Submitted"),
        ("pending", "Pending supplier approval"),
        ("approved", "Approved"),
        ("processing", "Processing"),
        ("shipped", "Shipped"),
        ("partially_delivered", "Partially delivered"),
        ("delivered", "Delivered"),
        ("rejected", "Rejected"),
        ("cancelled", "Cancelled"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    connection = models.ForeignKey(
        SupplierConnection,
        on_delete=models.PROTECT,
        related_name="purchase_orders",
    )

    # ID generated by supplier after order submission
    supplier_order_id = models.CharField(
        max_length=150,
        blank=True,
        default="",
    )

    reference_number = models.CharField(
        max_length=50,
        unique=True,
        editable=False,
    )

    status = models.CharField(
        max_length=30,
        choices=STATUS_CHOICES,
        default="draft",
    )

    total_amount = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        default=0,
    )

    currency = models.CharField(max_length=10, default="ETB")

    notes = models.TextField(blank=True)
    supplier_response = models.JSONField(default=dict, blank=True)

    submitted_at = models.DateTimeField(null=True, blank=True)
    approved_at = models.DateTimeField(null=True, blank=True)
    shipped_at = models.DateTimeField(null=True, blank=True)
    delivered_at = models.DateTimeField(null=True, blank=True)

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="supplier_purchase_orders",
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["connection", "supplier_order_id"],
                condition=~models.Q(supplier_order_id=""),
                name="unique_external_supplier_order",
            )
        ]

    def save(self, *args, **kwargs):
        if not self.reference_number:
            self.reference_number = (
                f"SUP-{uuid.uuid4().hex[:12].upper()}"
            )
        super().save(*args, **kwargs)

    def __str__(self):
        return self.reference_number


class SupplierPurchaseOrderItem(models.Model):
    order = models.ForeignKey(
        SupplierPurchaseOrder,
        on_delete=models.CASCADE,
        related_name="items",
    )
    supplier_product = models.ForeignKey(
        SupplierProduct,
        on_delete=models.PROTECT,
        related_name="order_items",
    )
    supplier_variant_id = models.CharField(max_length=100, blank=True, default="")
    product_name = models.CharField(max_length=255)
    sku = models.CharField(max_length=100, blank=True, default="")
    color = models.CharField(max_length=100, blank=True, default="")
    size = models.CharField(max_length=100, blank=True, default="")

    unit_price = models.DecimalField(max_digits=12, decimal_places=2)
    quantity = models.PositiveIntegerField()
    delivered_quantity = models.PositiveIntegerField(default=0)

    # NEW: how many units were actually published to the storefront
    published_quantity = models.PositiveIntegerField(default=0)
    published_at = models.DateTimeField(null=True, blank=True)

    @property
    def subtotal(self):
        return self.unit_price * self.quantity

    @property
    def remaining_quantity(self):
        return max(0, self.quantity - self.delivered_quantity)

    @property
    def publishable_quantity(self):
        """Units that are delivered but not yet published."""
        delivered = self.delivered_quantity or 0
        published = self.published_quantity or 0
        return max(0, delivered - published)
# ============================================================
# GOODS RECEIPT
# Records actual products received from supplier
# ============================================================
class SupplierGoodsReceipt(models.Model):

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    order = models.ForeignKey(
        SupplierPurchaseOrder,
        on_delete=models.PROTECT,
        related_name="receipts",
    )

    receipt_number = models.CharField(max_length=60, unique=True)

    received_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="supplier_goods_receipts",
    )

    received_at = models.DateTimeField(default=timezone.now)

    notes = models.TextField(blank=True)

    # Prevent posting the same receipt to inventory twice.
    inventory_updated = models.BooleanField(default=False)
    inventory_updated_at = models.DateTimeField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-received_at"]

    def __str__(self):
        return self.receipt_number


# ============================================================
# GOODS RECEIPT ITEMS
# ============================================================
class SupplierGoodsReceiptItem(models.Model):

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    receipt = models.ForeignKey(
        SupplierGoodsReceipt,
        on_delete=models.CASCADE,
        related_name="items",
    )

    purchase_order_item = models.ForeignKey(
        SupplierPurchaseOrderItem,
        on_delete=models.PROTECT,
        related_name="receipt_items",
    )

    received_quantity = models.PositiveIntegerField(default=0)
    damaged_quantity = models.PositiveIntegerField(default=0)

    notes = models.TextField(blank=True)

    @property
    def accepted_quantity(self):
        return max(0, self.received_quantity - self.damaged_quantity)


# ============================================================
# SUPPLIER WEBHOOK EVENT
# Prevent duplicate event processing
# ============================================================
class SupplierWebhookEvent(models.Model):

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    connection = models.ForeignKey(
        SupplierConnection,
        on_delete=models.CASCADE,
        related_name="webhook_events",
    )

    event_id = models.CharField(max_length=150)
    event_type = models.CharField(max_length=100)

    payload = models.JSONField(default=dict, blank=True)

    processed = models.BooleanField(default=False)
    processing_error = models.TextField(blank=True)

    received_at = models.DateTimeField(auto_now_add=True)
    processed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["connection", "event_id"],
                name="unique_supplier_webhook_event",
            )
        ]
        ordering = ["-received_at"]

    def __str__(self):
        return f"{self.event_type} - {self.event_id}"
