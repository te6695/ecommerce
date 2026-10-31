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
    
    # --- NEW FIELD FOR IMAGE SEARCH ---
    image_hash = models.CharField(
        max_length=64, blank=True, null=True, db_index=True, 
        help_text="Perceptual hash for visual search"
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

    def generate_image_hash(self):
        """Finds the primary image and calculates its visual fingerprint."""
        media = self.media.filter(media_type="image", is_primary=True).first()
        img_field = media.file if media else None
        
        if not img_field:
            img = self.images.filter(is_primary=True).first() or self.images.first()
            img_field = img.image if img else None

        if img_field:
            try:
                # Check if the file is hosted on a CDN (like Cloudinary)
                if hasattr(img_field, 'url') and str(img_field.url).startswith('http'):
                    # Download the image into memory
                    response = requests.get(img_field.url, timeout=10)
                    response.raise_for_status()
                    img = Image.open(BytesIO(response.content))
                else:
                    # Local file
                    with img_field.open('rb') as f:
                        img = Image.open(f)
                
                # Calculate hash
                hash_val = str(imagehash.phash(img))
                
                if self.image_hash != hash_val:
                    Product.objects.filter(pk=self.pk).update(image_hash=hash_val)
                    self.image_hash = hash_val
                    print(f"Successfully hashed {self.name}: {hash_val}")
            except Exception as e:
                print(f"Failed to hash image for {self.name}: {e}")


class ProductImage(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    product = models.ForeignKey(
        Product, on_delete=models.CASCADE, related_name="images"
    )
    image = models.ImageField(upload_to="products/")
    alt_text = models.CharField(max_length=200, blank=True)
    is_primary = models.BooleanField(default=False)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["-is_primary", "order", "id"]


class ProductMedia(models.Model):
    """Extra gallery media: front/back overlay images and video previews."""
    MEDIA_TYPES = [
        ("image", "Image"),
        ("video", "Video"),
    ]
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    product = models.ForeignKey(
        Product, on_delete=models.CASCADE, related_name="media"
    )
    variant = models.ForeignKey(
        "ProductVariant", on_delete=models.SET_NULL, null=True, blank=True,
        related_name="media",
    )
    media_type = models.CharField(max_length=10, choices=MEDIA_TYPES, default="image")
    file = models.FileField(upload_to="product_media/")
    alt_text = models.CharField(max_length=200, blank=True)
    is_overlay = models.BooleanField(
        default=False,
        help_text="Show as small overlay on top of the main image (e.g. back view).",
    )
    overlay_x = models.FloatField(default=0.82, help_text="0..1 from left")
    overlay_y = models.FloatField(default=0.08, help_text="0..1 from top")
    overlay_width = models.FloatField(default=0.16, help_text="0..1 of container width")
    is_primary = models.BooleanField(default=False)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["-is_primary", "order", "id"]

@receiver(post_save, sender=ProductImage)
@receiver(post_save, sender=ProductMedia)
def update_product_image_hash(sender, instance, **kwargs):
    """Triggers when an image is uploaded or updated."""
    # Only recalculate if an image file exists and it's marked primary
    if instance.product and (getattr(instance, 'is_primary', False) or sender == ProductImage):
        instance.product.generate_image_hash()



class Inventory(models.Model):
    """
    Stock is 1:1 with Product. Auto-updated later by order signals.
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
        return self.stock <= self.reorder_level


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
        unique_together = ("product", "user")   # one review per user per product
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.product.name} — {self.rating}★ by {self.user.email}"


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
    quantity = models.PositiveIntegerField(default=1)
    added_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("cart", "product")

    @property
    def subtotal(self):
        return self.product.current_price * self.quantity


class Order(models.Model):
    STATUS_CHOICES = [
        ("pending", "Pending payment"),
        ("paid", "Paid"),
        ("processing", "Processing"),
        ("shipped", "Shipped"),
        ("delivered", "Delivered"),
        ("canceled", "Canceled"),
        ("refund_requested", "Refund requested"),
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

    # Warranty expiry (set when delivered_at is set)
    warranty_expires_at = models.DateTimeField(null=True, blank=True)

    # Delivery condition (customer picks at confirmation)
    delivery_condition = models.CharField(
        max_length=20,
        choices=[
            ("ok", "Received in good condition"),
            ("damaged", "Received but physically damaged"),
        ],
        default="ok",
    )
    delivery_condition_note = models.TextField(blank=True)

    @property
    def warranty_active(self):
        if not self.warranty_expires_at:
            return False
        from django.utils import timezone
        return timezone.now() <= self.warranty_expires_at

    @property
    def warranty_hours(self):
        """Compute warranty duration based on categories in the order."""
        # If any product belongs to an "electronics" category → 1 week
        categories = {
            item.product.category.slug
            for item in self.items.select_related("product__category")
            if item.product and item.product.category
        }
        if "electronics" in categories:
            return 24 * 7   # 7 days
        return 24           # 24 hours

    class Meta:
        ordering = ["-created_at"]


class OrderItem(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(Product, on_delete=models.SET_NULL, null=True)
    # snapshot at purchase time
    product_name = models.CharField(max_length=200)
    unit_price = models.DecimalField(max_digits=12, decimal_places=2)
    quantity = models.PositiveIntegerField(default=1)

    @property
    def subtotal(self):
        return self.unit_price * self.quantity


class Refund(models.Model):
    STATUS_CHOICES = [
        ("requested", "Requested"),
        ("approved", "Approved"),
        ("rejected", "Rejected"),
        ("paid", "Paid"),
    ]
    # Customer must choose one of these
    REASON_TYPE_CHOICES = [
        ("unfunctional", "Product is unfunctional / does not work"),
        ("wrong_item", "Product ordered is not what was delivered"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="refunds")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    reason = models.TextField()
    reason_type = models.CharField(
        max_length=30, choices=REASON_TYPE_CHOICES, default="unfunctional"
    )
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="requested")
    review_note = models.TextField(blank=True)
    proof_image = models.ImageField(upload_to="refunds/", null=True, blank=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name="reviewed_refunds",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)


class ChatThread(models.Model):
    """
    One chat per refund request. A customer opens it when they submit a refund.
    An order_manager claims it (or is auto-assigned) to respond.
    """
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
        ordering = ["created_at"]  # FIFO queue


class ChatMessage(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    thread = models.ForeignKey(
        ChatThread, on_delete=models.CASCADE, related_name="messages"
    )
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
    )
    text = models.TextField(blank=True)
    image = models.ImageField(
        upload_to="chat_images/", null=True, blank=True
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]
class ProductView(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="product_views")
    product = models.ForeignKey(Product, on_delete=models.CASCADE)
    viewed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-viewed_at"]
class ProductVariant(models.Model):
    """A specific color/size combination of a product with its own stock."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    product = models.ForeignKey(
        Product, on_delete=models.CASCADE, related_name="variants"
    )
    color = models.CharField(max_length=60, blank=True)
    color_hex = models.CharField(max_length=7, blank=True, default="")
    size = models.CharField(max_length=40, blank=True)
    sku = models.CharField(max_length=120, blank=True)
    price_override = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True,
        validators=[MinValueValidator(0)],
    )
    stock = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["color", "size"]
        unique_together = ("product", "color", "size")

    def __str__(self):
        parts = [self.color, self.size]
        label = " / ".join(p for p in parts if p) or "default"
        return f"{self.product.name} — {label}"


