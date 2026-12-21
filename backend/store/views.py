from datetime import timedelta
from django.utils import timezone
from decimal import Decimal
from locations.services import check_deliverability   
from rest_framework import status
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from accounts.models import User, AccountAppeal, Notification
from rest_framework.views import APIView
from django.db.models import Q, Avg, Count, F, Sum,Case, When, Value, IntegerField 
from django.db.models import ProtectedError
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
import requests
from .models import (
    Category, Product, ProductImage, Inventory, Review,
    Cart, CartItem, Order, OrderItem, Refund,
    ChatThread, ChatMessage, ProductView,
    ProductMedia,ProductTimeDiscount,ProductAdvertisement                            
)
from .serializers import (
    CategorySerializer, CategoryWriteSerializer,
    ProductListSerializer, ProductDetailSerializer, ProductWriteSerializer,
    ProductImageSerializer, InventorySerializer, ReviewSerializer,
    CartItemSerializer, OrderSerializer, OrderItemSerializer,
    RefundSerializer, ChatThreadSerializer, ChatMessageSerializer,
    ProductMediaSerializer,ProductImageWriteSerializer,ProductAdvertisementSerializer, ProductTimeDiscountSerializer                        
)
from accounts.permissions import HasPermCode
from django.db import transaction,IntegrityError
from django.conf import settings
from payments.chapa import initialize_payment, verify_payment
import base64
import io
from io import BytesIO
import imagehash
from PIL import Image


# ============================================================
# HELPERS
# ============================================================
def _is_manager(user):
    if not user.is_authenticated:
        return False
    try:
        return user.role is not None and user.role.name in (
            "admin", "store_manager", "order_manager",
        )
    except Exception:
        return False


# ============================================================
# PUBLIC READ
# ============================================================
class CategoryListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        qs = Category.objects.filter(is_active=True)
        return Response(
            CategorySerializer(qs, many=True, context={"request": request}).data
        )
class ProductListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        qs = (
            Product.objects
            .select_related("category", "inventory")
            .prefetch_related("images", "reviews", "time_discounts")
        )

        if not _is_manager(request.user):
            qs = qs.filter(is_active=True)

        # --- text search ---
        q = request.query_params.get("search")
        if q:
            qs = qs.filter(
                Q(name__icontains=q) | Q(description__icontains=q)
                | Q(brand__icontains=q) | Q(tags__icontains=q)
            )

        # --- category ---
        cat = request.query_params.get("category")
        if cat:
            qs = qs.filter(category__slug=cat)

        # --- price range ---
        min_p = request.query_params.get("min_price")
        max_p = request.query_params.get("max_price")
        if min_p:
            qs = qs.filter(price__gte=min_p)
        if max_p:
            qs = qs.filter(price__lte=max_p)

        # --- in_stock: consider both Inventory and per-image stock ---
        if request.query_params.get("in_stock") == "true":
            qs = qs.filter(
                Q(inventory__stock__gt=0) | Q(images__stock__gt=0)
            ).distinct()

        # --- size filter ---
        size_q = request.query_params.get("size")
        if size_q:
            qs = qs.filter(images__size__iexact=size_q).distinct()

        # --- min rating ---
        min_rating = request.query_params.get("min_rating")
        if min_rating:
            qs = qs.annotate(
                avg_rating=Avg("reviews__rating")
            ).filter(avg_rating__gte=min_rating)

        # =========================================================
        # SORTING LOGIC (WITH LIVE DISCOUNT PRIORITY)
        # =========================================================
        sort = request.query_params.get("sort", "newest")
        now = timezone.now()

        # 1. Annotate a flag for whether the product has an active time discount
        live_discount_condition = Case(
            When(
                time_discounts__is_active=True,
                time_discounts__starts_at__lte=now,
                time_discounts__ends_at__gte=now,
                then=Value(1)
            ),
            default=Value(0),
            output_field=IntegerField()
        )
        qs = qs.annotate(has_live_discount=live_discount_condition)

        # 2. Apply sorting (always prioritizing live discounts first)
        if sort == "price_asc":
            qs = qs.annotate(
                effective_price=Coalesce("discount_price", "price")
            ).order_by("-has_live_discount", "effective_price")
        elif sort == "price_desc":
            qs = qs.annotate(
                effective_price=Coalesce("discount_price", "price")
            ).order_by("-has_live_discount", "-effective_price")
        elif sort == "rating":
            qs = qs.annotate(
                avg_rating=Avg("reviews__rating")
            ).order_by("-has_live_discount", "-avg_rating")
        else:
            # Default "newest" or any other sort
            qs = qs.order_by("-has_live_discount", "-created_at")

        # Prevent duplicate rows caused by joins in Case/When
        qs = qs.distinct()

        # --- pagination ---
        page = int(request.query_params.get("page", 1))
        page_size = int(request.query_params.get("page_size", 12))
        start, end = (page - 1) * page_size, page * page_size

        total = qs.count()
        items = qs[start:end]

        return Response({
            "count": total,
            "page": page,
            "page_size": page_size,
            "results": ProductListSerializer(
                items, many=True, context={"request": request}
            ).data,
        })

class ProductDetailView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug):
        is_manager = _is_manager(request.user)

        qs = (
            Product.objects
            .select_related("category", "inventory")
            .prefetch_related("images", "media", "reviews__user")
        )
        try:
            product = (
                qs.get(slug=slug) if is_manager else qs.get(slug=slug, is_active=True)
            )
        except Product.DoesNotExist:
            return Response({"error": "Product not found."}, status=404)

        # log view (browsing history)
        if request.user.is_authenticated and not is_manager:
            last_view = ProductView.objects.filter(
                user=request.user, product=product
            ).first()
            if not last_view or (timezone.now() - last_view.viewed_at).seconds > 600:
                ProductView.objects.create(user=request.user, product=product)

        data = ProductDetailSerializer(product, context={"request": request}).data
        data["reviews"] = ReviewSerializer(product.reviews.all(), many=True).data
        return Response(data)


class ReviewCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, slug):
        try:
            product = Product.objects.get(slug=slug, is_active=True)
        except Product.DoesNotExist:
            return Response({"error": "Product not found."}, status=404)

        rating = int(request.data.get("rating", 0))
        if rating < 1 or rating > 5:
            return Response({"error": "Rating must be 1–5."}, status=400)

        review, created = Review.objects.update_or_create(
            product=product,
            user=request.user,
            defaults={
                "rating": rating,
                "comment": request.data.get("comment", ""),
            },
        )
        return Response(
            ReviewSerializer(review).data,
            status=201 if created else 200,
        )


# ============================================================
# CATEGORIES / PRODUCTS: WRITE
# ============================================================
class CategoryCreateView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_categories"
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def post(self, request):
        s = CategoryWriteSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        cat = s.save()
        return Response(CategoryWriteSerializer(cat).data, status=201)


class CategoryDetailView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_categories"
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_object(self, pk):
        return get_object_or_404(Category, pk=pk)

    def patch(self, request, pk):
        cat = self.get_object(pk)
        s = CategoryWriteSerializer(cat, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        return Response(CategoryWriteSerializer(cat).data)

    def delete(self, request, pk):
        cat = self.get_object(pk)
        cat.delete()
        return Response(status=204)


class ProductCreateView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_products"
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def post(self, request):
        s = ProductWriteSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        product = s.save()
        return Response(
            ProductDetailSerializer(product, context={"request": request}).data,
            status=201,
        )


class ProductWriteDetailView(APIView):
    permission_classes = [
        IsAuthenticated,
        HasPermCode,
    ]

    required_permission = "manage_products"

    parser_classes = [
        MultiPartParser,
        FormParser,
        JSONParser,
    ]

    def patch(self, request, pk):
        product = get_object_or_404(
            Product,
            pk=pk,
        )

        old_effective_price = (
            product.discount_price
            if product.discount_price is not None
            else product.price
        )

        serializer = ProductWriteSerializer(
            product,
            data=request.data,
            partial=True,
        )

        serializer.is_valid(
            raise_exception=True
        )

        serializer.save()

        product.refresh_from_db()

        new_effective_price = (
            product.discount_price
            if product.discount_price is not None
            else product.price
        )

        # ------------------------------------------------------
        # PRICE DROP NOTIFICATION
        # ------------------------------------------------------
        if (
            old_effective_price > new_effective_price
        ):
            from accounts.notification_service import (
                notify_price_discount_to_interested_customers,
            )

            notify_price_discount_to_interested_customers(
                product=product,
                old_price=old_effective_price,
                new_price=new_effective_price,
            )

        return Response(
            ProductDetailSerializer(
                product,
                context={"request": request},
            ).data
        )

    def delete(self, request, pk):
        product = get_object_or_404(
            Product,
            pk=pk,
        )

        product.delete()

        return Response(
            status=204
        )
# ============================================================
# PRODUCT IMAGES (per-color variants)
# ============================================================
class ProductImageUploadView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_products"
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, pk):
        product = get_object_or_404(Product, pk=pk)
        if not request.FILES.get("image"):
            return Response({"error": "No image uploaded."}, status=400)

        s = ProductImageWriteSerializer(data=request.data)
        s.is_valid(raise_exception=True)

        if s.validated_data.get("is_primary"):
            ProductImage.objects.filter(
                product=product, is_primary=True
            ).update(is_primary=False)

        img = s.save(product=product)
        return Response(
            ProductImageSerializer(img, context={"request": request}).data,
            status=201,
        )


class ProductImageUpdateView(APIView):
    """PATCH: update per-color stock / color / reorder / image
       DELETE: remove one color image (with active-order guard)."""
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_products"
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def patch(self, request, pk, image_id):
        img = get_object_or_404(ProductImage, pk=image_id, product__pk=pk)

        s = ProductImageWriteSerializer(img, data=request.data, partial=True)
        s.is_valid(raise_exception=True)

        if s.validated_data.get("is_primary"):
            ProductImage.objects.filter(
                product__pk=pk, is_primary=True
            ).exclude(pk=img.pk).update(is_primary=False)

        s.save()
        return Response(
            ProductImageSerializer(img, context={"request": request}).data
        )

    def delete(self, request, pk, image_id):
        img = get_object_or_404(ProductImage, pk=image_id, product__pk=pk)

        if OrderItem.objects.filter(
            image=img,
            order__status__in=["pending", "paid", "processing"],
        ).exists():
            return Response(
                {"error": "This image is part of an active order and cannot be deleted."},
                status=400,
            )

        try:
            img.image.delete(save=False)
        except Exception:
            pass
        img.delete()
        return Response(status=204)


# NOTE: ProductImageDeleteView was REMOVED — merged into ProductImageUpdateView.delete
# so there's only one endpoint for delete. If your urls.py still routes to
# ProductImageDeleteView, delete that route.


# ============================================================
# INVENTORY (fallback stock + aggregates)
# ============================================================
class InventoryListView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_inventory"

    def get(self, request):
        qs = (
            Inventory.objects
            .select_related("product")
            .prefetch_related("product__images")
            .all()
            .order_by("stock", "product__name")
        )
        low_only = request.query_params.get("low_only")
        if low_only == "true":
            qs = [i for i in qs if i.is_low]
        return Response(InventorySerializer(qs, many=True).data)


class InventoryUpdateView(APIView):
    permission_classes = [
        IsAuthenticated,
        HasPermCode,
    ]

    required_permission = "manage_inventory"

    def patch(self, request, pk):
        inv = get_object_or_404(
            Inventory,
            pk=pk,
        )

        stock = request.data.get("stock")
        reorder = request.data.get(
            "reorder_level"
        )

        if stock is not None:
            try:
                stock_val = int(stock)

                if stock_val < 0:
                    return Response(
                        {
                            "error": (
                                "Stock cannot be negative."
                            )
                        },
                        status=400,
                    )

                inv.stock = stock_val

            except (
                ValueError,
                TypeError,
            ):
                return Response(
                    {
                        "error": (
                            "Stock must be a valid integer."
                        )
                    },
                    status=400,
                )

        if reorder is not None:
            try:
                reorder_val = int(reorder)

                if reorder_val < 0:
                    return Response(
                        {
                            "error": (
                                "Reorder level cannot be negative."
                            )
                        },
                        status=400,
                    )

                inv.reorder_level = reorder_val

            except (
                ValueError,
                TypeError,
            ):
                return Response(
                    {
                        "error": (
                            "Reorder level must be a valid integer."
                        )
                    },
                    status=400,
                )

        inv.save()

        if (
            inv.stock > 0
            and inv.stock <= inv.reorder_level
        ):
            from accounts.notification_service import (
                notify_low_stock,
            )

            notify_low_stock(inv)

        return Response(
            InventorySerializer(inv).data
        )

# ============================================================
# CART
# ============================================================
def get_or_create_cart(user):
    cart, _ = Cart.objects.get_or_create(user=user)
    return cart


class CartView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        cart = get_or_create_cart(request.user)
        items = cart.items.select_related("product", "image").all()
        return Response({
            "items": CartItemSerializer(items, many=True, context={"request": request}).data,
            "total": sum(i.subtotal for i in items),
        })

    def post(self, request):
        """Merge guest cart (optionally with imageId) into DB cart."""
        cart = get_or_create_cart(request.user)
        guest_items = request.data.get("items") or []
        merged = 0

        for it in guest_items:
            pid = it.get("productId") or it.get("product_id")
            iid = it.get("imageId") or it.get("image_id")
            qty = int(it.get("quantity", 1))
            if not pid or qty < 1:
                continue

            try:
                product = Product.objects.get(pk=pid, is_active=True)
            except Product.DoesNotExist:
                continue

            image = None
            if iid:
                image = ProductImage.objects.filter(pk=iid, product=product).first()

            ci, created = CartItem.objects.get_or_create(
                cart=cart, product=product, image=image,
                defaults={"quantity": qty},
            )
            if not created:
                ci.quantity += qty
                ci.save()
            merged += 1

        return Response({"merged": merged})


class CartItemAddView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        cart = get_or_create_cart(request.user)

        pid = request.data.get("product")
        image_id = request.data.get("image")

        try:
            qty = int(request.data.get("quantity", 1))
        except (TypeError, ValueError):
            return Response(
                {"error": "Quantity must be a valid integer."},
                status=400,
            )

        if qty < 1:
            return Response(
                {"error": "Quantity must be at least 1."},
                status=400,
            )

        try:
            product = Product.objects.select_related(
                "inventory"
            ).get(
                pk=pid,
                is_active=True,
            )
        except Product.DoesNotExist:
            return Response(
                {"error": "Product not found."},
                status=404,
            )

        selected_image = None

        # ---------------------------------------------------------
        # SELECT PRODUCT IMAGE / COLOR
        # ---------------------------------------------------------
        if image_id:
            try:
                selected_image = ProductImage.objects.get(
                    pk=image_id,
                    product=product,
                )
            except ProductImage.DoesNotExist:
                return Response(
                    {"error": "Selected image not found."},
                    status=404,
                )

        elif product.images.exists():
            selected_image = (
                product.images.filter(is_primary=True).first()
            )

            if not selected_image:
                selected_image = (
                    product.images.filter(stock__gt=0).first()
                )

            if not selected_image:
                selected_image = product.images.first()

        # ---------------------------------------------------------
        # GET ACTUAL STOCK
        #
        # If a color/image was selected, that image's stock is used.
        # Otherwise the product inventory stock is used.
        #
        # IMPORTANT:
        # reorder_level is NOT used here.
        # ---------------------------------------------------------
        if selected_image:
            stock = selected_image.stock or 0
        else:
            inventory = getattr(product, "inventory", None)
            stock = inventory.stock if inventory else 0

        # ---------------------------------------------------------
        # ONLY STOCK == 0 MEANS OUT OF STOCK
        # ---------------------------------------------------------
        if stock == 0:
            return Response(
                {"error": "Out of stock."},
                status=400,
            )

        # ---------------------------------------------------------
        # GET / CREATE CART ITEM
        # ---------------------------------------------------------
        ci, created = CartItem.objects.get_or_create(
            cart=cart,
            product=product,
            image=selected_image,
            defaults={
                "quantity": 0,
            },
        )

        new_qty = ci.quantity + qty

        # ---------------------------------------------------------
        # DO NOT ALLOW MORE THAN AVAILABLE STOCK
        # ---------------------------------------------------------
        if new_qty > stock:
            return Response(
                {
                    "error": f"Only {stock} available."
                },
                status=400,
            )

        ci.quantity = new_qty

        # Reset abandoned-cart timer when customer actively
        # adds this item again.
        ci.added_at = timezone.now()

        ci.save(
            update_fields=[
                "quantity",
                "added_at",
            ]
        )

        # Update cart activity timestamp.
        cart.save(update_fields=["updated_at"])

        items = cart.items.select_related(
            "product",
            "image",
        ).all()

        return Response(
            {
                "items": CartItemSerializer(
                    items,
                    many=True,
                    context={"request": request},
                ).data,
                "total": sum(
                    i.subtotal for i in items
                ),
            }
        )
class CartItemUpdateView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, pk):
        """Update the quantity of a cart item."""
        cart = get_or_create_cart(request.user)

        try:
            item = cart.items.select_related("product", "image").get(pk=pk)
        except CartItem.DoesNotExist:
            return Response({"error": "Cart item not found."}, status=404)

        try:
            quantity = int(request.data.get("quantity", 1))
        except (TypeError, ValueError):
            return Response({"error": "Quantity must be a valid integer."}, status=400)

        # --- TREAT 0 AS DELETE ---
        if quantity <= 0:
            try:
                with transaction.atomic():
                    # Remove ONLY from the cart. Product stays safe in store.
                    CartItem.objects.filter(pk=item.pk).delete()
                    cart.save(update_fields=["updated_at"])
            except Exception as e:
                return Response({"error": f"Could not remove item: {str(e)}"}, status=400)
            
            items = cart.items.select_related("product", "image").all()
            return Response({
                "items": CartItemSerializer(items, many=True, context={"request": request}).data,
                "total": sum(i.subtotal for i in items),
            })

        # --- SAFELY CHECK STOCK ---
        stock = 0
        if item.image:
            stock = item.image.stock or 0
        elif hasattr(item.product, "inventory") and item.product.inventory:
            stock = item.product.inventory.stock or 0

        if quantity > stock:
            return Response({"error": f"Only {stock} available."}, status=400)

        # --- UPDATE QUANTITY ---
        try:
            with transaction.atomic():
                # Use .update() to bypass model save() validation crashes
                CartItem.objects.filter(pk=item.pk).update(
                    quantity=quantity,
                    added_at=timezone.now()
                )
                cart.save(update_fields=["updated_at"])
        except Exception as e:
            return Response({"error": f"Could not update: {str(e)}"}, status=400)

        items = cart.items.select_related("product", "image").all()
        return Response({
            "items": CartItemSerializer(items, many=True, context={"request": request}).data,
            "total": sum(i.subtotal for i in items),
        })

    def delete(self, request, pk):
        """Remove an item from the cart safely."""
        cart = get_or_create_cart(request.user)

        try:
            item = cart.items.get(pk=pk)
        except CartItem.DoesNotExist:
            return Response({"error": "Cart item not found."}, status=404)

        # --- FORCE DELETE VIA QUERYSET ---
        try:
            with transaction.atomic():
                # This deletes ONLY the CartItem. The Product remains available for others.
                CartItem.objects.filter(pk=item.pk).delete()
                cart.save(update_fields=["updated_at"])
        except Exception as e:
            return Response({"error": f"Could not remove item: {str(e)}"}, status=400)

        items = cart.items.select_related("product", "image").all()
        return Response({
            "items": CartItemSerializer(items, many=True, context={"request": request}).data,
            "total": sum(i.subtotal for i in items),
        })
class OrderCreateView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request):
        if request.user.is_blocked:
            return Response(
                {"error": "Your account is blocked."},
                status=403,
            )

        if not request.user.is_profile_complete:
            return Response(
                {"error": "Complete your profile first."},
                status=403,
            )

        cart = get_or_create_cart(request.user)

        items = list(
            cart.items.select_related(
                "product",
                "product__inventory",
                "image",
            )
        )

        if not items:
            return Response(
                {"error": "Cart is empty."},
                status=400,
            )

        # =========================================================
        # STOCK VALIDATION
        # =========================================================
        for item in items:
            if item.image:
                stock = item.image.stock or 0
            else:
                inventory = getattr(item.product, "inventory", None)
                stock = inventory.stock if inventory else 0

            if stock == 0:
                return Response(
                    {"error": f"{item.product.name} is out of stock."},
                    status=400,
                )

            if item.quantity > stock:
                return Response(
                    {"error": f"Only {stock} of {item.product.name} available."},
                    status=400,
                )

        # =========================================================
        # CUSTOMER / SHIPPING INFORMATION
        # =========================================================
        full_name = request.data.get("full_name", "").strip()
        phone = request.data.get("phone", "").strip()
        address = request.data.get("shipping_address", "").strip()
        note = request.data.get("note", "").strip()

        if not full_name or not phone or not address:
            return Response(
                {"error": "Full name, phone, and shipping address are required."},
                status=400,
            )

        # =========================================================
        # LOCATION / DELIVERABILITY CHECK
        # =========================================================
        from locations.services import check_deliverability

        latitude = request.data.get("latitude")
        longitude = request.data.get("longitude")

        try:
            latitude = float(latitude) if latitude not in (None, "") else None
            longitude = float(longitude) if longitude not in (None, "") else None
        except (TypeError, ValueError):
            return Response(
                {"error": "Invalid latitude/longitude format."},
                status=400,
            )

        delivery = check_deliverability(
            latitude=latitude,
            longitude=longitude,
            address=address,
            user=request.user,
        )

        if not delivery.deliverable:
            return Response(
                {
                    "error": "This location is not currently deliverable.",
                    "reason": delivery.reason,
                    "deliverable": False,
                },
                status=400,
            )

        # =========================================================
        # CALCULATE TOTAL (UPDATED FOR TIME DISCOUNTS)
        # =========================================================
        subtotal = Decimal("0.00")
        
        # We will store the validated final prices here to use when creating OrderItems
        item_final_prices = {}

        for item in items:
            # 1. Check for Time-Limited Discount
            disc = item.product.active_time_discount()
            if disc:
                base_price = item.product.discount_price or item.product.price
                final_unit_price = disc.discounted_price(base_price)
            # 2. Fallback to standard discount
            elif item.product.discount_price:
                final_unit_price = item.product.discount_price
            # 3. Fallback to base price
            else:
                final_unit_price = item.product.price

            # Save the calculated price
            item_final_prices[item.id] = final_unit_price
            
            # Calculate subtotal based on this new price
            subtotal += (final_unit_price * item.quantity)

        delivery_fee = delivery.fee or Decimal("0.00")
        total = subtotal + delivery_fee

        # =========================================================
        # CREATE ORDER
        # =========================================================
        order = Order.objects.create(
            user=request.user,
            full_name=full_name,
            phone=phone,
            shipping_address=address,
            note=note,
            total_amount=total,
            status="pending",
            delivery_zone=delivery.zone,
            delivery_fee=delivery_fee,
            delivery_latitude=latitude,
            delivery_longitude=longitude,
        )

        # =========================================================
        # CREATE ORDER ITEMS
        # =========================================================
        for item in items:
            image = item.image
            final_price = item_final_prices[item.id]

            OrderItem.objects.create(
                order=order,
                product=item.product,
                image=image,
                product_image_url=(image.image.url if image and image.image else ""),
                color=(image.color if image else ""),
                color_hex=(image.color_hex if image else ""),
                size=(image.size if image else ""),
                product_name=item.product.name,
                unit_price=final_price,  # <-- DISCOUNT APPLIED HERE
                quantity=item.quantity,
            )

        # =========================================================
        # INITIALIZE PAYMENT
        # =========================================================
        result = initialize_payment(
            order=order,
            user=request.user,
            callback_url=settings.CHAPA_CALLBACK_URL,
            return_url=settings.CHAPA_RETURN_URL,
        )

        # =========================================================
        # PAYMENT INITIALIZATION FAILED
        # =========================================================
        if result.get("status") != "success":
            from accounts.notification_service import (
                notify_payment_failed,
            )

            notify_payment_failed(
                user=request.user,
                order=order,
                failure_reason=result.get("message", "Could not start payment."),
            )

            order.delete()

            return Response(
                {"error": result.get("message", "Could not start payment.")},
                status=400,
            )

        # =========================================================
        # SAVE CHAPA INFORMATION
        # =========================================================
        order.chapa_tx_ref = result["tx_ref"]
        order.chapa_checkout_url = result["checkout_url"]

        order.save(
            update_fields=[
                "chapa_tx_ref",
                "chapa_checkout_url",
            ]
        )

        return Response(
            {
                "order": OrderSerializer(
                    order,
                    context={"request": request},
                ).data,
                "checkout_url": result["checkout_url"],
                "delivery": {
                    "zone": delivery.zone.name if delivery.zone else None,
                    "fee": str(delivery_fee),
                    "estimated_days": delivery.days,
                },
            },
            status=201,
        )
class MyOrdersView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        # Orders hidden by the customer are excluded only from
        # the customer's order page.
        #
        # The Order record remains in the database so managers
        # can still use it for history, reports, refunds, and analysis.
        qs = (
            request.user.orders
            .filter(is_hidden_by_customer=False)
            .prefetch_related("items")
            .all()
        )

        return Response(
            OrderSerializer(
                qs,
                many=True,
                context={"request": request},
            ).data
        )


class OrderDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        try:
            order = (
                request.user.orders
                .prefetch_related("items")
                .get(pk=pk)
            )
        except Order.DoesNotExist:
            return Response(
                {"error": "Not found."},
                status=404,
            )

        return Response(
            OrderSerializer(
                order,
                context={"request": request},
            ).data
        )

    def delete(self, request, pk):
        try:
            order = request.user.orders.get(pk=pk)
        except Order.DoesNotExist:
            return Response(
                {"error": "Order not found."},
                status=404,
            )

        # ------------------------------------------------------
        # ONLY COMPLETED / TERMINAL ORDERS CAN BE HIDDEN
        # ------------------------------------------------------
        # This is intentionally an allow-list.
        #
        # Active orders such as:
        #   pending
        #   paid
        #   processing
        #   shipped
        #   refund_requested
        #
        # must remain visible to the customer.
        #
        # "Delete" here does NOT delete the database record.
        # It only hides the order from this customer's page.
        # Managers will still have access to the order.
        # ------------------------------------------------------
        hideable_statuses = [
            "delivered",
            "refunded",
            "canceled",
            "pending",
            "shipped"
        ]

        if order.status not in hideable_statuses:
            return Response(
                {
                    "error": (
                        "This order cannot be deleted while it is active. "
                        "Active orders must remain visible until the "
                        "order process is completed."
                    )
                },
                status=400,
            )

        # ------------------------------------------------------
        # SOFT DELETE / CUSTOMER HIDE ONLY
        # ------------------------------------------------------
        order.is_hidden_by_customer = True
        order.save(
            update_fields=["is_hidden_by_customer"]
        )

        return Response(status=204)

# ============================================================
# REFUND REQUEST (customer)
# ============================================================
REFUND_ALLOWED_REASONS = ["unfunctional", "wrong_item", "damaged"]

class OrderRefundRequestView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [
        MultiPartParser,
        FormParser,
        JSONParser,
    ]
    @transaction.atomic
    def post(self, request, pk):
        try:
            order = request.user.orders.get(pk=pk)
        except Order.DoesNotExist:
            return Response({"error": "Not found."}, status=404)

        if not order.warranty_active:
            return Response(
                {"error": "Warranty expired. Refund window closed."},
                status=400,
            )

        if order.status != "delivered":
            return Response(
                {"error": "Refunds only for delivered orders."},
                status=400,
            )

        reason_type = (request.data.get("reason_type") or "").strip()
        resolution_type = (request.data.get("resolution_type") or "refund_amount").strip()

        if reason_type not in REFUND_ALLOWED_REASONS:
            return Response(
                {
                    "error": (
                        "Refund reason must be 'unfunctional', 'wrong_item', or 'damaged'."
                    )
                },
                status=400,
            )

        if resolution_type not in ["refund_amount", "replacement"]:
            return Response(
                {"error": "Resolution type must be 'refund_amount' or 'replacement'."},
                status=400,
            )

        reason = (request.data.get("reason") or "").strip()

        if not reason:
            return Response(
                {"error": "Reason is required."},
                status=400,
            )

        proof = request.FILES.get("proof_image")

        refund = Refund.objects.create(
            order=order,
            user=request.user,
            reason=reason,
            reason_type=reason_type,
            resolution_type=resolution_type, # NEW FIELD
            amount=order.total_amount,
            proof_image=proof,
        )

        thread, created = ChatThread.objects.get_or_create(
            refund=refund,
            defaults={
                "customer": request.user,
                "status": "queued",
            },
        )

        order.status = "refund_requested"
        order.save(update_fields=["status"])

        # ------------------------------------------------------
        # STAFF REFUND NOTIFICATION
        # ------------------------------------------------------
        from accounts.notification_service import (
            notify_refund_request,
            notify_chat_queue,
        )

        notify_refund_request(refund)

        # ------------------------------------------------------
        # CHAT QUEUE NOTIFICATION
        # ------------------------------------------------------
        queue_count = ChatThread.objects.filter(status="queued").count()

        notify_chat_queue(
            customer=request.user,
            queue_count=queue_count,
        )

        return Response(
            RefundSerializer(refund).data,
            status=201,
        )
# ============================================================
# CHAPA VERIFY
# ============================================================
class ChapaVerifyView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        tx_ref = (
            request.query_params.get("tx_ref")
            or request.query_params.get("trx_ref")
            or ""
        )

        if not tx_ref:
            return Response(
                {"error": "Missing tx_ref/trx_ref"},
                status=400,
            )

        result = verify_payment(tx_ref)

        result_data = result.get("data")

        if not isinstance(result_data, dict):
            result_data = {}

        provider_status = (
            result_data.get("status") or ""
        ).lower()

        # ------------------------------------------------------
        # PAYMENT FAILURE / NOT SUCCESS
        # ------------------------------------------------------
        if not (
            result.get("status") == "success"
            and provider_status == "success"
        ):
            failure_reason = (
                result.get("message")
                or result_data.get("message")
                or result_data.get("reason")
                or result_data.get("error")
                or result_data.get("status")
                or "Payment was not completed."
            )

            try:
                failed_order = Order.objects.get(
                    chapa_tx_ref=tx_ref,
                )
            except Order.DoesNotExist:
                failed_order = None

            if failed_order:
                from accounts.notification_service import (
                    notify_payment_failed,
                )

                notify_payment_failed(
                    user=failed_order.user,
                    order=failed_order,
                    failure_reason=failure_reason,
                )

            return Response(
                {
                    "status": "not_paid",
                    "reason": str(failure_reason),
                    "raw": result,
                }
            )

        # ------------------------------------------------------
        # SUCCESS
        # ------------------------------------------------------
        with transaction.atomic():
            try:
                order = (
                    Order.objects
                    .select_for_update()
                    .get(chapa_tx_ref=tx_ref)
                )
            except Order.DoesNotExist:
                return Response(
                    {"error": "Order not found"},
                    status=404,
                )

            was_pending = order.status == "pending"

            if was_pending:
                order.status = "paid"
                order.paid_at = timezone.now()
                order.payment_reference = (
                    result_data.get("reference", "")
                )

                order.save(
                    update_fields=[
                        "status",
                        "paid_at",
                        "payment_reference",
                    ]
                )

                from accounts.notification_service import (
                    notify_payment_success,
                    notify_low_stock,
                    notify_low_stock_image,
                    notify_frequent_purchase,
                )

                # --------------------------------------------------
                # TICKET LINK
                # --------------------------------------------------
                ticket_template = getattr(
                    settings,
                    "FRONTEND_TICKET_URL",
                    "/orders/{id}/ticket",
                )

                ticket_link = ticket_template.format(
                    id=order.id
                )

                notify_payment_success(
                    user=order.user,
                    order=order,
                    ticket_link=ticket_link,
                )

                # --------------------------------------------------
                # STOCK + PURCHASE NOTIFICATIONS
                # --------------------------------------------------
                

                purchase_cutoff = (
                    timezone.now()
                    - timedelta(hours=24)
                )

                for item in order.items.select_related(
                    "product",
                    "image",
                ):
                    # ----------------------------------------------
                    # REDUCE STOCK
                    # ----------------------------------------------
                    if item.image:
                        item.image.stock = max(
                            0,
                            item.image.stock - item.quantity,
                        )

                        item.image.save(
                            update_fields=["stock"]
                        )

                        notify_low_stock_image(
                            item.image
                        )

                    else:
                        inventory = getattr(
                            item.product,
                            "inventory",
                            None,
                        )

                        if inventory:
                            inventory.stock = max(
                                0,
                                inventory.stock - item.quantity,
                            )

                            inventory.save(
                                update_fields=["stock"]
                            )

                            notify_low_stock(
                                inventory
                            )

                    # ----------------------------------------------
                    # FREQUENT PURCHASE
                    # ----------------------------------------------
                    purchase_count = (
                        OrderItem.objects
                        .filter(
                            product=item.product,
                            order__status__in=[
                                "paid",
                                "processing",
                                "shipped",
                                "delivered",
                            ],
                            order__created_at__gte=(
                                purchase_cutoff
                            ),
                        )
                        .aggregate(
                            total=Sum("quantity")
                        )["total"]
                        or 0
                    )

                    notify_frequent_purchase(
                        product=item.product,
                        purchase_count=purchase_count,
                        period_hours=24,
                        threshold=5,
                    )

                # ----------------------------------------------
                # CLEAR CUSTOMER CART
                # ----------------------------------------------
                CartItem.objects.filter(
                    cart__user=order.user
                ).delete()

        return Response(
            {
                "status": "paid",
                "order_id": str(order.id),
            }
        )

# ============================================================
# ORDER MANAGER: ORDERS
# ============================================================
class AdminOrderListView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_orders"

    def get(self, request):
        status_filter = request.query_params.get("status", "all")
        q = request.query_params.get("q", "").strip()

        qs = Order.objects.select_related("user").prefetch_related("items").all()

        if status_filter != "all":
            qs = qs.filter(status=status_filter)

        if q:
            qs = qs.filter(user__email__icontains=q)

        return Response(
            OrderSerializer(qs, many=True, context={"request": request}).data
        )


class AdminOrderUpdateStatusView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_orders"

    def post(self, request, pk):
        return Response(
            {"error": "Order managers cannot modify order status."}, status=403
        )


# ============================================================
# REFUNDS (manager)
# ============================================================
class AdminRefundListView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_refunds"

    def get(self, request):
        status_filter = request.query_params.get("status", "requested")
        qs = Refund.objects.select_related("user", "order", "reviewed_by")
        if status_filter != "all":
            qs = qs.filter(status=status_filter)
        qs = qs.order_by("-created_at")
        return Response(RefundSerializer(qs, many=True).data)


# ============================================================
# store/views.py  →  AdminRefundReviewView
# ============================================================
class AdminRefundReviewView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_refunds"
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def post(self, request, pk):
        refund = get_object_or_404(
            Refund.objects.select_related("order", "user"),
            pk=pk,
        )

        action = request.data.get("action")
        note = (request.data.get("note") or "").strip()

        # ❌ REMOVED: "dispatch_replacement"
        if action not in ["approve", "reject", "paid"]:
            return Response({"error": "Invalid action."}, status=400)

        if refund.status in ("paid", "rejected"):
            return Response({"error": f"Refund already {refund.status}."}, status=400)

        # ------------------------------------------------------
        # SEQUENCE ENFORCEMENT
        # Money refund requires the item to be physically back
        # at the store. Replacement does NOT — it auto-dispatches
        # from RefundScanProcessView, and by the time the manager
        # sees it in this page, it's already on its way.
        # ------------------------------------------------------
        if action == "paid":
            if refund.resolution_type != "refund_amount":
                return Response({"error": "This is not a money refund."}, status=400)
            if not refund.store_received:
                return Response(
                    {"error": "The returned item must be received at the store before uploading payment proof."},
                    status=400,
                )

        with transaction.atomic():
            order = refund.order

            # 1. APPROVE
            if action == "approve":
                refund.status = "approved"
                order.status = "refund_approved"
                order.save(update_fields=["status"])

            # 2. REJECT
            elif action == "reject":
                refund.status = "rejected"
                order.status = "delivered"
                order.save(update_fields=["status"])

            # 3. MONEY REFUND PAID
            elif action == "paid":
                refund.status = "paid"
                refund.payment_reference = request.data.get("payment_reference", "")
                refund.payment_proof = request.FILES.get("payment_proof")
                order.status = "refunded"
                order.save(update_fields=["status"])

                # Restore stock (money refund only)
                order_items = Order.objects.prefetch_related(
                    "items__image", "items__product"
                ).get(pk=refund.order_id)
                for item in order_items.items.all():
                    if item.image:
                        item.image.stock += item.quantity
                        item.image.save(update_fields=["stock"])
                    else:
                        inv = getattr(item.product, "inventory", None)
                        if inv:
                            inv.stock += item.quantity
                            inv.save(update_fields=["stock"])

            refund.review_note = note
            refund.reviewed_by = request.user
            refund.reviewed_at = timezone.now()
            refund.save()

            # --------------------------------------------------
            # NOTIFICATIONS
            # --------------------------------------------------
            from accounts.models import Notification

            if action == "approve":
                Notification.objects.create(
                    user=refund.user,
                    notification_type="refund",
                    title="Refund Approved",
                    message=(
                        f"Your refund request for order #{refund.order_id} has been approved. "
                        + ("A replacement will be dispatched once your return reaches the store."
                           if refund.resolution_type == "replacement"
                           else "Please have the item ready for the shipper to pick up.")
                        + (f" Manager note: {note}" if note else "")
                    ),
                    link=f"/refunds/{refund.id}",
                    metadata={
                        "event": "refund_approved",
                        "refund_id": str(refund.id),
                        "order_id": str(refund.order_id),
                        "manager_id": str(request.user.id),
                    },
                    dedupe_key=f"refund-approved-{refund.id}",
                )

            elif action == "reject":
                Notification.objects.create(
                    user=refund.user,
                    notification_type="refund",
                    title="Refund Rejected",
                    message=(
                        f"Your refund request for order #{refund.order_id} was rejected."
                        + (f" Reason: {note}" if note else "")
                    ),
                    link=f"/refunds/{refund.id}",
                    metadata={
                        "event": "refund_rejected",
                        "refund_id": str(refund.id),
                        "order_id": str(refund.order_id),
                        "manager_id": str(request.user.id),
                        "reason": note,
                    },
                    dedupe_key=f"refund-rejected-{refund.id}",
                )

            elif action == "paid":
                payment_reference = refund.payment_reference or ""
                proof_message = " Payment proof has been submitted." if refund.payment_proof else ""
                reference_message = f" Payment reference: {payment_reference}." if payment_reference else ""

                Notification.objects.create(
                    user=refund.user,
                    notification_type="refund",
                    title="Refund Completed",
                    message=(
                        f"Your refund for order #{refund.order_id} has been completed."
                        f"{proof_message}{reference_message}"
                        + (f" Manager note: {note}" if note else "")
                    ),
                    link=f"/refunds/{refund.id}",
                    metadata={
                        "event": "refund_paid",
                        "refund_id": str(refund.id),
                        "order_id": str(refund.order_id),
                        "manager_id": str(request.user.id),
                        "payment_reference": payment_reference,
                        "has_payment_proof": bool(refund.payment_proof),
                    },
                    dedupe_key=f"refund-paid-{refund.id}",
                )

        return Response(RefundSerializer(refund).data)
class AdminShippingReviewView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "review_shipping"

    def get(self, request):
        hours = int(request.query_params.get("hours", 24))
        cutoff = timezone.now() - timedelta(hours=hours)

        qs = (
            Order.objects.filter(status="paid")
            .filter(paid_at__lt=cutoff)
            .filter(confirmed_by_customer=False)
            .select_related("user")
            .prefetch_related("items")
            .order_by("paid_at")
        )
        return Response(
            OrderSerializer(qs, many=True, context={"request": request}).data
        )


# ============================================================
# DELIVERY CONFIRMATION (customer)
# ============================================================
class OrderConfirmDeliveryView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        try:
            order = request.user.orders.get(pk=pk)
        except Order.DoesNotExist:
            return Response({"error": "Order not found."}, status=404)

        # ✅ Only block if it's already confirmed. 
        # Allow it regardless of status, so replacements and edge cases work.
        if order.confirmed_by_customer:
            return Response({"error": "Already confirmed."}, status=400)

        condition = request.data.get("delivery_condition", "ok")
        if condition not in ["ok", "damaged"]:
            return Response(
                {"error": "delivery_condition must be 'ok' or 'damaged'."},
                status=400,
            )
        condition_note = (request.data.get("delivery_condition_note") or "").strip()

        when = request.data.get("when")
        if when:
            try:
                from django.utils.dateparse import parse_datetime
                delivered_at = parse_datetime(when) or timezone.now()
            except Exception:
                delivered_at = timezone.now()
        else:
            delivered_at = timezone.now()

        if delivered_at > timezone.now():
            delivered_at = timezone.now()

        order.delivered_at = delivered_at
        order.confirmed_by_customer = True
        order.status = "delivered"
        order.delivery_condition = condition
        order.delivery_condition_note = condition_note

        # Warranty starts when the customer CONFIRMS
        order.warranty_expires_at = timezone.now() + timedelta(
            hours=order.warranty_hours
        )

        order.save(update_fields=[
            "status", "delivered_at", "confirmed_by_customer",
            "delivery_condition", "delivery_condition_note",
            "warranty_expires_at", "updated_at",
        ])
        
        return Response(OrderSerializer(order, context={"request": request}).data)
class RefundChatView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def _get_refund_for_user(self, request, refund_id):
        try:
            refund = Refund.objects.select_related(
                "user",
                "order",
                "reviewed_by",
            ).get(pk=refund_id)
        except Refund.DoesNotExist:
            return None, Response(
                {"error": "Refund not found."},
                status=404,
            )

        user = request.user
        role_name = (
            user.role.name
            if user.role
            else None
        )

        if role_name == "customer":
            if refund.user_id != user.id:
                return None, Response(
                    {"error": "Not allowed."},
                    status=403,
                )

        elif role_name in (
            "order_manager",
            "admin",
            "store_manager",
        ):
            pass

        else:
            return None, Response(
                {"error": "Not allowed."},
                status=403,
            )

        return refund, None

    # ----------------------------------------------------------
    # Thread-level guard for managers (non-admin)
    # queued  -> claimable (allowed)
    # active  -> only if assigned to request.user
    # closed  -> only if assigned to request.user
    # admin / superuser -> always allowed
    # ----------------------------------------------------------
    def _manager_thread_guard(self, request, thread):
        role_name = (
            request.user.role.name
            if request.user.role
            else None
        )

        if role_name not in (
            "order_manager",
            "admin",
            "store_manager",
        ):
            return None  # customers handled in _get_refund_for_user

        is_admin = bool(
            request.user.is_superuser or role_name == "admin"
        )
        if is_admin:
            return None

        if thread.status == "queued":
            return None

        if (
            thread.assigned_manager
            and thread.assigned_manager != request.user
        ):
            return Response(
                {
                    "error": (
                        "This chat is assigned to another manager."
                    )
                },
                status=403,
            )

        return None

    def get(self, request, refund_id):
        refund, err = self._get_refund_for_user(
            request,
            refund_id,
        )

        if err:
            return err

        thread, _ = ChatThread.objects.get_or_create(
            refund=refund,
            defaults={
                "customer": refund.user,
            },
        )

        guard = self._manager_thread_guard(request, thread)
        if guard:
            return guard

        role_name = (
            request.user.role.name
            if request.user.role
            else None
        )

        # ------------------------------------------------------
        # MANAGER OPENS QUEUED CHAT
        # ------------------------------------------------------
        if role_name in (
            "order_manager",
            "admin",
            "store_manager",
        ):
            if thread.status == "queued":
                thread.assigned_manager = request.user
                thread.status = "active"

                thread.save(
                    update_fields=[
                        "assigned_manager",
                        "status",
                    ]
                )

        # ------------------------------------------------------
        # MARK OTHER MESSAGES AS READ
        # ------------------------------------------------------
        ChatMessage.objects.filter(
            thread=thread,
            is_read=False,
        ).exclude(
            sender=request.user
        ).update(is_read=True)

        return Response(
            ChatThreadSerializer(
                thread,
                context={"request": request},
            ).data
        )

    def post(self, request, refund_id):
        refund, err = self._get_refund_for_user(
            request,
            refund_id,
        )

        if err:
            return err

        thread, _ = ChatThread.objects.get_or_create(
            refund=refund,
            defaults={
                "customer": refund.user,
            },
        )

        guard = self._manager_thread_guard(request, thread)
        if guard:
            return guard

        role_name = (
            request.user.role.name
            if request.user.role
            else None
        )

        # ------------------------------------------------------
        # MANAGER ACCESS / ASSIGNMENT
        # ------------------------------------------------------
        if role_name in (
            "order_manager",
            "admin",
            "store_manager",
        ):
            if thread.status == "queued":
                thread.assigned_manager = request.user
                thread.status = "active"

                thread.save(
                    update_fields=[
                        "assigned_manager",
                        "status",
                    ]
                )

        text = (
            request.data.get("text") or ""
        ).strip()

        image = request.FILES.get("image")

        if not text and not image:
            return Response(
                {
                    "error": (
                        "Message must have text or an image."
                    )
                },
                status=400,
            )

        msg = ChatMessage.objects.create(
            thread=thread,
            sender=request.user,
            text=text,
            image=image,
        )

        # ======================================================
        # CUSTOMER -> MANAGER NOTIFICATION
        # ======================================================
        if role_name == "customer":

            manager = thread.assigned_manager

            if manager:
                from accounts.models import Notification

                Notification.objects.create(
                    user=manager,
                    notification_type="chat",
                    title="New Refund Chat Message",
                    message=(
                        f"{request.user.full_name} sent you "
                        f"a new message about refund "
                        f"#{refund.id}."
                    ),
                    link=f"/refunds/{refund.id}",
                    metadata={
                        "event": "refund_chat_message",
                        "refund_id": str(refund.id),
                        "thread_id": str(thread.id),
                        "sender_id": str(request.user.id),
                    },
                    dedupe_key=(
                        f"refund-chat-{msg.id}"
                    ),
                )

            else:
                # If nobody is assigned yet, notify staff with
                # refund permission.
                from accounts.models import Notification

                User = request.user.__class__

                managers = User.objects.filter(
                    is_active=True,
                ).exclude(
                    id=request.user.id,
                )

                for manager in managers:
                    try:
                        if not manager.has_perm_code(
                            "manage_refunds"
                        ):
                            continue
                    except Exception:
                        continue

                    Notification.objects.create(
                        user=manager,
                        notification_type="chat",
                        title="Customer Waiting in Refund Chat",
                        message=(
                            f"{request.user.full_name} sent a "
                            f"new refund chat message."
                        ),
                        link=f"/refunds/{refund.id}",
                        metadata={
                            "event": "refund_chat_message",
                            "refund_id": str(refund.id),
                            "thread_id": str(thread.id),
                            "sender_id": str(
                                request.user.id
                            ),
                        },
                        dedupe_key=(
                            f"refund-chat-{msg.id}-"
                            f"{manager.id}"
                        ),
                    )

        # ======================================================
        # MANAGER -> CUSTOMER NOTIFICATION
        # ======================================================
        elif role_name in (
            "order_manager",
            "admin",
            "store_manager",
        ):

            from accounts.models import Notification

            Notification.objects.create(
                user=refund.user,
                notification_type="chat",
                title="New Message From Refund Manager",
                message=(
                    f"{request.user.full_name} sent you "
                    f"a new message about refund "
                    f"#{refund.id}."
                ),
                link=f"/refunds/{refund.id}",
                metadata={
                    "event": "refund_manager_chat_message",
                    "refund_id": str(refund.id),
                    "thread_id": str(thread.id),
                    "sender_id": str(request.user.id),
                },
                dedupe_key=(
                    f"refund-manager-chat-{msg.id}"
                ),
            )

        return Response(
            ChatMessageSerializer(
                msg,
                context={"request": request},
            ).data,
            status=201,
        )
class RefundChatCloseView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, refund_id):
        try:
            refund = Refund.objects.select_related("user").get(pk=refund_id)
        except Refund.DoesNotExist:
            return Response({"error": "Refund not found."}, status=404)

        try:
            thread = ChatThread.objects.get(refund=refund)
        except ChatThread.DoesNotExist:
            return Response({"error": "Chat thread not found."}, status=404)

        role_name = request.user.role.name if request.user.role else None
        
        # 1. Customer can only close their own chat
        if role_name == "customer":
            if thread.customer_id != request.user.id:
                return Response({"error": "Not allowed."}, status=403)
        
        # 2. Managers can close, but only if they are the assigned manager (Admin can close any)
        elif role_name in ("order_manager", "admin", "store_manager"):
            if thread.assigned_manager and thread.assigned_manager_id != request.user.id and role_name != "admin":
                return Response({"error": "Only the assigned manager can close this chat."}, status=403)
        else:
            return Response({"error": "Not allowed."}, status=403)

        thread.status = "closed"
        thread.save(update_fields=["status", "updated_at"])

        ChatMessage.objects.create(
            thread=thread,
            sender=request.user,
            text=(
                "This conversation has been closed by the customer." 
                if role_name == "customer" else 
                "This conversation has been closed by the order manager. "
                "You can reopen it if you have more questions."
            ),
        )

        return Response(
            ChatThreadSerializer(thread, context={"request": request}).data
        )

class ManagerChatQueueView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_refunds"

    def get(self, request):
        role_name = request.user.role.name if request.user.role else None
        is_admin = request.user.is_superuser or role_name == "admin"

        scope = request.query_params.get("scope", "queue")

        qs = ChatThread.objects.select_related(
            "customer", "refund", "refund__order", "assigned_manager"
        )

        # ── Non-admin: only threads assigned to them (plus unassigned queue) ──
        if not is_admin:
            if scope == "queue":
                # Unassigned queued chats are visible so they can claim them
                qs = qs.filter(status="queued", assigned_manager__isnull=True)
            elif scope == "mine":
                qs = qs.filter(assigned_manager=request.user)
            elif scope == "active":
                qs = qs.filter(status="active", assigned_manager=request.user)
            elif scope == "closed":
                qs = qs.filter(status="closed", assigned_manager=request.user)
            elif scope == "all":
                # For managers, "all" = only their own threads
                qs = qs.filter(assigned_manager=request.user)
            else:
                qs = qs.filter(status="queued", assigned_manager__isnull=True)
        else:
            # Admin sees everything
            if scope == "mine":
                qs = qs.filter(assigned_manager=request.user)
            elif scope == "active":
                qs = qs.filter(status="active")
            elif scope == "closed":
                qs = qs.filter(status="closed")
            elif scope == "all":
                pass
            else:
                qs = qs.filter(status="queued")

        qs = qs.order_by("-updated_at")
        return Response(
            ChatThreadSerializer(qs, many=True, context={"request": request}).data
        )

class ManagerChatDetailView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_refunds"
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_thread(self, thread_id):
        return get_object_or_404(
            ChatThread.objects.select_related("customer", "refund"),
            pk=thread_id,
        )

    def _check_access(self, request, thread):
        role_name = request.user.role.name if request.user.role else None
        is_admin = request.user.is_superuser or role_name == "admin"
        if is_admin:
            return None
        if (
            thread.assigned_manager_id
            and thread.assigned_manager_id != request.user.id
        ):
            return Response(
                {"error": "This chat is assigned to another manager."},
                status=403,
            )
        return None

    def get(self, request, thread_id):
        thread = self.get_thread(thread_id)
        err = self._check_access(request, thread)
        if err:
            return err

        if thread.status == "queued":
            thread.assigned_manager = request.user
            thread.status = "active"
            thread.save(update_fields=["assigned_manager", "status"])

        return Response(
            ChatThreadSerializer(thread, context={"request": request}).data
        )

    def post(self, request, thread_id):
        thread = self.get_thread(thread_id)
        err = self._check_access(request, thread)
        if err:
            return err

        if thread.status == "queued":
            thread.assigned_manager = request.user
            thread.status = "active"
            thread.save(update_fields=["assigned_manager", "status"])

        text = (request.data.get("text") or "").strip()
        image = request.FILES.get("image")
        if not text and not image:
            return Response(
                {"error": "Message must have text or an image."}, status=400
            )

        msg = ChatMessage.objects.create(
            thread=thread, sender=request.user, text=text, image=image,
        )
        return Response(
            ChatMessageSerializer(msg, context={"request": request}).data,
            status=201,
        )

class RefundChatReopenView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, refund_id):
        try:
            thread = ChatThread.objects.select_related(
                "customer", "refund", "refund__order"
            ).get(refund_id=refund_id)
        except ChatThread.DoesNotExist:
            return Response({"error": "Chat thread not found."}, status=404)

        role_name = request.user.role.name if request.user.role else None
        is_admin = bool(request.user.is_superuser or role_name == "admin")

        # ---- Permission check ----
        if role_name == "customer":
            if thread.customer_id != request.user.id:
                return Response({"error": "Not allowed."}, status=403)

        elif role_name in ("order_manager", "admin", "store_manager"):
            if not is_admin:
                # Non-admin manager: only the assigned manager may reopen
                if thread.assigned_manager_id != request.user.id:
                    return Response(
                        {"error": "Only the assigned manager can reopen this chat."},
                        status=403,
                    )
        else:
            return Response({"error": "Not allowed."}, status=403)

        if thread.status != "closed":
            return Response(
                {"error": "This chat is not closed."}, status=400
            )

        # ---- Reopen ----
        if role_name == "customer":
            # Customer reopens → back to queue, unassigned
            thread.status = "queued"
            thread.assigned_manager = None
        else:
            # Manager/admin reopens → stays with them, active again
            thread.status = "active"
            thread.assigned_manager = request.user

        thread.save(
            update_fields=["status", "assigned_manager", "updated_at"]
        )

        if role_name == "customer":
            from accounts.notification_service import notify_chat_queue

            queue_count = ChatThread.objects.filter(status="queued").count()
            notify_chat_queue(
                customer=request.user,
                queue_count=queue_count,
            )

        return Response(
            ChatThreadSerializer(thread, context={"request": request}).data
        )
# ============================================================
# RECOMMENDATIONS (AI proxy)
# ============================================================
class RecommendationProxyView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user_id = request.user.id
        ai_url = f"{settings.AI_ENGINE_URL}/api/v1/recommendations?user_id={user_id}"

        try:
            res = requests.get(ai_url, timeout=5)
            res.raise_for_status()
            data = res.json()
            ai_products = data.get("recommendations", [])
            rec_ids = [
                p.get("id") for p in ai_products
                if isinstance(p, dict) and p.get("id")
            ]
        except Exception as e:
            print(f"AI Engine error: {e}")
            rec_ids = []

        if not rec_ids:
            fallback = (
                Product.objects.filter(is_active=True)
                .select_related("category", "inventory")
                .order_by("-reviews__rating")[:8]
            )
            return Response(
                ProductListSerializer(
                    fallback, many=True, context={"request": request}
                ).data
            )

        products = (
            Product.objects.filter(id__in=rec_ids, is_active=True)
            .select_related("category", "inventory")
        )

        return Response(
            ProductListSerializer(
                products, many=True, context={"request": request}
            ).data
        )


class OrdersByUserView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        user_id = request.query_params.get("user_id")
        if not user_id:
            return Response({"error": "user_id required"}, status=400)

        qs = (
            Order.objects.filter(user_id=user_id)
            .prefetch_related("items")
            .order_by("-created_at")[:50]
        )

        data = []
        for o in qs:
            data.append({
                "id": str(o.id),
                "status": o.status,
                "items": [
                    {
                        "product": str(item.product_id) if item.product_id else None,
                        "product_name": item.product_name,
                        "color": item.color,
                        "quantity": item.quantity,
                    }
                    for item in o.items.all()
                ],
            })
        return Response(data)


class AIUserDataView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        user_id = request.query_params.get("user_id")
        if not user_id:
            return Response({"error": "user_id required"}, status=400)

        purchased_ids = list(
            OrderItem.objects.filter(order__user_id=user_id)
            .values_list("product_id", flat=True)
        )

        viewed_ids = list(
            ProductView.objects.filter(user_id=user_id)
            .order_by("-viewed_at")
            .values_list("product_id", flat=True)
            .distinct()[:20]
        )

        return Response({
            "purchases": [str(pid) for pid in purchased_ids if pid],
            "views": [str(pid) for pid in viewed_ids if pid],
        })


# ============================================================
# PRODUCT MEDIA (overlay / video) 
# ============================================================
class ProductMediaUploadView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_products"
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, pk):
        product = get_object_or_404(Product, pk=pk)

        data = request.data.dict() if hasattr(request.data, "dict") else dict(request.data)
        if "file" in request.FILES:
            data["file"] = request.FILES["file"]

        s = ProductMediaSerializer(data=data, context={"request": request})
        s.is_valid(raise_exception=True)

        if s.validated_data.get("is_primary"):
            ProductMedia.objects.filter(
                product=product, is_primary=True
            ).update(is_primary=False)

        s.save(product=product)
        return Response(s.data, status=201)


class ProductMediaDeleteView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_products"

    def delete(self, request, pk, media_id):
        media = get_object_or_404(ProductMedia, pk=media_id, product__pk=pk)
        try:
            media.file.delete(save=False)
        except Exception:
            pass
        media.delete()
        return Response(status=204)


# ============================================================
# VISUAL SEARCH (unchanged)
# ============================================================
class SearchByImageAPIView(APIView):
    permission_classes = [AllowAny]
    parser_classes = [JSONParser]

    EXACT_HASH_DIFF = 6
    REJECT_HASH_DIFF = 20
    MAX_RELATED = 12

    def _load_product_image(self, product):
        media = product.media.filter(media_type="image", is_primary=True).first()
        img_field = media.file if media else None
        if not img_field:
            img = product.images.filter(is_primary=True).first() or product.images.first()
            img_field = img.image if img else None
        if not img_field:
            return None
        if hasattr(img_field, "url") and str(img_field.url).startswith("http"):
            r = requests.get(img_field.url, timeout=10)
            r.raise_for_status()
            return Image.open(BytesIO(r.content)).convert("RGB")
        with img_field.open("rb") as f:
            return Image.open(f).convert("RGB")

    def post(self, request):
        base64_image = request.data.get("image")
        if not base64_image:
            return Response({"error": "No image provided."}, status=400)

        try:
            _, imgstr = base64_image.split(";base64,")
            image_bytes = base64.b64decode(imgstr)
        except Exception:
            return Response({"error": "Invalid image format."}, status=400)

        try:
            uploaded_img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
            uploaded_hash = imagehash.phash(uploaded_img)

            products = (
                Product.objects.filter(is_active=True, image_hash__isnull=False)
                .exclude(image_hash="")
                .exclude(image_hash="None")
                .select_related("category", "inventory")
            )

            exact_matches = []
            closest_product = None
            lowest_hash_diff = float("inf")
            target_category = None

            for product in products:
                try:
                    if not product.image_hash or len(product.image_hash) < 10:
                        continue
                    stored_hash = imagehash.hex_to_hash(product.image_hash)
                    hash_diff = uploaded_hash - stored_hash

                    if hash_diff <= self.EXACT_HASH_DIFF:
                        exact_matches.append(product)
                        continue

                    if hash_diff < lowest_hash_diff:
                        lowest_hash_diff = hash_diff
                        closest_product = product
                        if product.category:
                            target_category = product.category
                except Exception:
                    continue

            if exact_matches:
                return Response({
                    "matched_product_slug": exact_matches[0].slug,
                    "match_type": "exact",
                    "results": ProductListSerializer(
                        exact_matches, many=True, context={"request": request}
                    ).data,
                })

            if closest_product and lowest_hash_diff <= self.REJECT_HASH_DIFF and target_category:
                related = self._get_category_products(target_category)
                return Response({
                    "matched_product_slug": None,
                    "match_type": "related",
                    "results": ProductListSerializer(
                        related, many=True, context={"request": request}
                    ).data,
                })

            return Response({
                "matched_product_slug": None,
                "match_type": "none",
                "results": [],
                "message": "No visually similar products found.",
            })

        except Exception as e:
            print(f"FATAL ERROR: {e}\n")
            return Response({"error": str(e)}, status=500)

    def _get_category_products(self, category):
        if not category:
            return []
        return list(
            Product.objects.filter(is_active=True, category=category)
            .select_related("inventory")[:self.MAX_RELATED]
        )
class CustomerConfirmRefundView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, refund_id):
        try:
            refund = Refund.objects.select_related(
                "user",
                "reviewed_by",
                "order",
            ).get(
                pk=refund_id,
                user=request.user,
            )
        except Refund.DoesNotExist:
            return Response({"error": "Refund not found."}, status=404)

        action = request.data.get("action")

        if action not in ("confirm_refund", "confirm_replacement"):
            return Response({"error": "Invalid action."}, status=400)

        # ======================================================
        # CUSTOMER CONFIRMED MONEY REFUND
        # ======================================================
        if action == "confirm_refund":
            if refund.resolution_type != "refund_amount":
                return Response(
                    {"error": "This is not a money refund."},
                    status=400,
                )

            # Money refund requires the manager to have marked it paid
            if refund.status != "paid":
                return Response(
                    {
                        "error": (
                            "Manager has not completed the refund "
                            "process yet."
                        )
                    },
                    status=400,
                )

            if refund.customer_confirmed:
                return Response(
                    {"error": "Already confirmed."},
                    status=400,
                )

            refund.customer_confirmed = True
            refund.customer_confirmed_at = timezone.now()
            refund.save(
                update_fields=[
                    "customer_confirmed",
                    "customer_confirmed_at",
                ]
            )

            from accounts.models import Notification

            if refund.reviewed_by:
                Notification.objects.create(
                    user=refund.reviewed_by,
                    notification_type="refund",
                    title="Customer Confirmed Refund Receipt",
                    message=(
                        f"{request.user.full_name} confirmed "
                        f"that the refund for order "
                        f"#{refund.order_id} was received."
                    ),
                    link=f"/refunds/{refund.id}",
                    metadata={
                        "event": "customer_confirmed_refund",
                        "refund_id": str(refund.id),
                        "order_id": str(refund.order_id),
                        "customer_id": str(request.user.id),
                    },
                    dedupe_key=f"customer-confirmed-refund-{refund.id}",
                )
            else:
                User = request.user.__class__
                managers = User.objects.filter(is_active=True).exclude(
                    id=request.user.id
                )
                for manager in managers:
                    try:
                        if not manager.has_perm_code("manage_refunds"):
                            continue
                    except Exception:
                        continue
                    Notification.objects.create(
                        user=manager,
                        notification_type="refund",
                        title="Customer Confirmed Refund Receipt",
                        message=(
                            f"{request.user.full_name} confirmed "
                            f"that the refund for order "
                            f"#{refund.order_id} was received."
                        ),
                        link=f"/refunds/{refund.id}",
                        metadata={
                            "event": "customer_confirmed_refund",
                            "refund_id": str(refund.id),
                            "order_id": str(refund.order_id),
                            "customer_id": str(request.user.id),
                        },
                        dedupe_key=(
                            f"customer-confirmed-refund-"
                            f"{refund.id}-{manager.id}"
                        ),
                    )

        # ======================================================
        # CUSTOMER CONFIRMED REPLACEMENT
        # (This action is what marks the refund paid, so it
        #  must NOT require refund.status == "paid" up front.)
        # ======================================================
        elif action == "confirm_replacement":
            if refund.resolution_type != "replacement":
                return Response(
                    {"error": "This is not a replacement request."},
                    status=400,
                )

            if refund.customer_confirmed_replacement:
                return Response(
                    {"error": "Already confirmed."},
                    status=400,
                )

            # Require prior scan verification: the frontend must
            # have called CustomerVerifyDeliveryScanView, and the
            # store must have dispatched the replacement.
            order = refund.order
            if (
                order.status != "shipped"
                or not refund.replacement_dispatched
            ):
                return Response(
                    {
                        "error": (
                            "Replacement is not ready for confirmation. "
                            "Scan the package first."
                        )
                    },
                    status=400,
                )

            condition = request.data.get("condition", "ok")
            if condition not in ["ok", "damaged"]:
                return Response(
                    {"error": "Condition must be 'ok' or 'damaged'."},
                    status=400,
                )

            now = timezone.now()

            refund.status = "paid"
            refund.customer_confirmed_replacement = True
            refund.customer_confirmed_replacement_at = now
            refund.replacement_condition = condition
            refund.save(update_fields=[
                "status",
                "customer_confirmed_replacement",
                "customer_confirmed_replacement_at",
                "replacement_condition",
            ])

            # Complete the order
            order.status = "delivered"
            order.delivered_at = now
            order.confirmed_by_customer = True
            order.delivery_condition = condition
            order.replacement_delivered_at = now
            order.replacement_shipped_by = order.shipped_by
            order.warranty_expires_at = now + timedelta(
                hours=order.warranty_hours
            )
            order.save(update_fields=[
                "status",
                "delivered_at",
                "confirmed_by_customer",
                "delivery_condition",
                "replacement_delivered_at",
                "replacement_shipped_by",
                "warranty_expires_at",
            ])

            from accounts.models import Notification

            if refund.reviewed_by:
                Notification.objects.create(
                    user=refund.reviewed_by,
                    notification_type="refund",
                    title="Customer Confirmed Replacement",
                    message=(
                        f"{request.user.full_name} confirmed "
                        f"receipt of the replacement for order "
                        f"#{refund.order_id}. "
                        f"Condition reported: {condition}."
                    ),
                    link=f"/refunds/{refund.id}",
                    metadata={
                        "event": "customer_confirmed_replacement",
                        "refund_id": str(refund.id),
                        "order_id": str(refund.order_id),
                        "customer_id": str(request.user.id),
                        "condition": condition,
                    },
                    dedupe_key=(
                        f"customer-confirmed-replacement-{refund.id}"
                    ),
                )

        return Response({"message": "Confirmation saved successfully."})
class ManagerChatUnreadCountView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_refunds"

    def get(self, request):
        role_name = request.user.role.name if request.user.role else None
        is_admin = request.user.is_superuser or role_name == "admin"

        qs = ChatMessage.objects.filter(
            thread__status="active",
            is_read=False,
        ).exclude(sender=request.user)

        if not is_admin:
            qs = qs.filter(thread__assigned_manager=request.user)

        return Response({"unread_count": qs.count()})

# NEW VIEW: Unread Count for Customers
class CustomerChatUnreadCountView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        count = ChatMessage.objects.filter(
            thread__refund__user=request.user,
            thread__status="active",
            is_read=False
        ).exclude(sender=request.user).count()
        return Response({"unread_count": count})

class DashboardStatsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        data = {}
        
        # Permission Checks
        can_products = user.is_superuser or user.has_perm_code("manage_products")
        can_inventory = user.is_superuser or user.has_perm_code("manage_inventory")
        can_orders = user.is_superuser or user.has_perm_code("manage_orders")
        can_users = user.is_superuser or user.has_perm_code("manage_users")
        
        if not (can_products or can_orders or can_inventory or can_users):
            return Response({"error": "No permission to view reports."}, status=403)

        # ==========================================
        # 1. STORE MANAGER: Inventory & Local Performance
        # ==========================================
        if can_products or can_inventory:
            data["products"] = Product.objects.count()
            data["categories"] = Category.objects.count()
            data["low_stock"] = Inventory.objects.filter(stock__lte=F('reorder_level')).count()
            data["out_of_stock"] = Inventory.objects.filter(stock=0).count()
            
            # Category Mix (Revenue by Category)
            category_mix = Category.objects.annotate(
                revenue=Sum('products__orderitem__unit_price'),
                items_sold=Sum('products__orderitem__quantity')
            ).filter(items_sold__gt=0).order_by('-revenue')[:5]
            
            data["category_mix"] = [
                {"name": c.name, "revenue": float(c.revenue or 0), "sold": c.items_sold} 
                for c in category_mix
            ]

        # ==========================================
        # 2. ORDER MANAGER: Fulfillment & Pipeline & DISCOUNTS
        # ==========================================
        if can_orders:
            orders = Order.objects.all()
            
            # Pipeline
            data["orders"] = {
                "total": orders.count(),
                "pending": orders.filter(status="pending").count(),
                "paid": orders.filter(status="paid").count(),
                "processing": orders.filter(status="processing").count(),
                "shipped": orders.filter(status="shipped").count(),
                "delivered": orders.filter(status="delivered").count(),
                "canceled": orders.filter(status="canceled").count(),
            }

            # Returns & Refunds
            data["returns"] = {
                "total": Refund.objects.count(),
                "pending": Refund.objects.filter(status="requested").count(),
                "reason_damaged": Refund.objects.filter(reason_type="damaged").count(),
                "reason_wrong": Refund.objects.filter(reason_type="wrong_item").count(),
            }

            # --- NEW: TIME-LIMITED DISCOUNT SALES BREAKDOWN ---
            
            # 1. Get all OrderItems from successful orders
            valid_orders = orders.filter(status__in=["paid", "processing", "shipped", "delivered"])
            order_items = OrderItem.objects.filter(order__in=valid_orders).select_related('product')
            
            # 2. Separate Discounted vs Regular Sales
            # An item is considered "discounted" if it has an active time discount OR was sold at a price lower than the product's base price.
            discount_items = []
            regular_items = []
            
            total_revenue = 0.0
            discount_revenue = 0.0

            for item in order_items:
                item_rev = float(item.subtotal)
                total_revenue += item_rev

                # Check if this product was sold during a time-limited discount
                # If the item's unit_price is less than the product's current_price (base price), it was discounted.
                is_discounted = False
                if item.product:
                    base_price = float(item.product.discount_price or item.product.price)
                    if float(item.unit_price) < base_price:
                        is_discounted = True
                
                # Fallback check: see if the product actually has a time discount record
                # covering the time this order was created.
                if item.product and not is_discounted:
                    if item.product.time_discounts.filter(
                        starts_at__lte=item.order.created_at, 
                        ends_at__gte=item.order.created_at
                    ).exists():
                        is_discounted = True

                if is_discounted:
                    discount_revenue += item_rev
                    discount_items.append({
                        "product_name": item.product_name,
                        "quantity": item.quantity,
                        "price_sold": float(item.unit_price),
                        "total": item_rev
                    })
                else:
                    regular_items.append(item_rev)

            data["revenue"] = total_revenue
            data["revenue_breakdown"] = {
                "regular_sales": total_revenue - discount_revenue,
                "discount_sales": discount_revenue,
                "items_sold_on_discount": discount_items[:10], # Top 10 discounted items
            }
            
            # Basket Metrics
            revenue_agg = valid_orders.aggregate(avg=Avg('total_amount'))
            data["avg_order_value"] = float(revenue_agg['avg'] or 0)

            # Recent Transactions (Latest 10)
            recent = orders.select_related('user').order_by('-created_at')[:10]
            data["recent_transactions"] = [
                {
                    "id": str(o.id),
                    "user_email": o.user.email if o.user else "Guest",
                    "date": o.created_at,
                    "amount": float(o.total_amount),
                    "status": o.status
                } for o in recent
            ]

        # ==========================================
        # 3. ADMIN: User Management
        # ==========================================
        if can_users:
            data["users"] = User.objects.count()
            data["appeals"] = AccountAppeal.objects.filter(status="pending").count()
            
            thirty_days_ago = timezone.now() - timedelta(days=30)
            data["new_customers_30d"] = User.objects.filter(
                role__name="customer", 
                date_joined__gte=thirty_days_ago
            ).count()
            
            blocked_count = User.objects.filter(is_blocked=True).count()
            data["blocked_customers"] = blocked_count
            data["blocked_users"] = blocked_count

        return Response(data)
# ============================================================
# FULFILLMENT: STORE MANAGER PACKING
# ============================================================
class StorePackOrderView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_inventory"

    def post(self, request, pk):
        order = get_object_or_404(Order, pk=pk)
        
        # ✅ Allow packing if it's a normal paid order OR a received return
        if order.status not in ["paid", "returned_to_store"]:
            return Response(
                {"error": f"Order is currently {order.status}. Only paid or received returns can be packed."}, 
                status=400
            )

        # If it's a return, verify it's actually a replacement before packing
        if order.status == "returned_to_store":
            refund = order.refunds.filter(status="approved").first()
            if not refund or refund.resolution_type != "replacement":
                return Response(
                    {"error": "This return does not require a replacement."}, 
                    status=400
                )

        order.status = "processing"
        order.save(update_fields=["status", "updated_at"])
        
        return Response({
            "message": "Order marked as packed and ready for shipper.", 
            "status": order.status
        })

# ============================================================
# FULFILLMENT: SHIPPER SCANNER
# ============================================================
class ShipperScanOrderView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_orders"

    def post(self, request):
        order_id = request.data.get("order_id")
        if not order_id:
            return Response({"error": "No order ID scanned."}, status=400)

        try:
            order = Order.objects.get(pk=order_id)
        except Order.DoesNotExist:
            return Response({"error": "Invalid Order ID."}, status=404)

        # ------------------------------------------------------
        # CASE 1: SHIPPER IS PICKING UP A RETURN FROM CUSTOMER
        # ------------------------------------------------------
        if order.status == "refund_approved":
            refund = order.refunds.filter(status="approved").first()
            if not refund:
                return Response({"error": "No approved refund found for this order."}, status=400)

            order.status = "returning_to_store"
            order.return_pickup_scanned_at = timezone.now()
            order.shipped_by = request.user
            order.save(update_fields=["status", "return_pickup_scanned_at", "shipped_by"])

            refund.return_pickup_verified = True
            refund.return_pickup_verified_at = timezone.now()
            refund.save(update_fields=["return_pickup_verified", "return_pickup_verified_at"])

            return Response({
                "message": "Return item collected from customer. Deliver to store.",
                "order_id": str(order.id),
                "status": order.status,
            })

        # ------------------------------------------------------
        # CASE 2: SHIPPER IS PICKING UP A NORMAL OR REPLACEMENT ORDER
        # ------------------------------------------------------
        if order.status not in ["paid", "processing"]:
            return Response({"error": f"Order is already {order.status}."}, status=400)

        order.status = "shipped"
        order.confirmed_by_customer = False  # 🔥 CRITICAL: Always reset this!
        
        is_replacement = order.refunds.filter(resolution_type="replacement").exists()
        update_fields = ["status", "confirmed_by_customer"]

        if is_replacement:
            order.replacement_shipped_by = request.user
            update_fields.append("replacement_shipped_by")
        else:
            order.shipped_by = request.user
            update_fields.append("shipped_by")

        order.save(update_fields=update_fields)
        return Response({
            "message": "Order verified and marked as shipped.",
            "order_id": str(order.id),
            "customer_name": order.full_name,
            "address": order.shipping_address,
            "shipper_name": request.user.full_name
        })

# ============================================================
# store/views.py → CustomerVerifyDeliveryScanView
# ============================================================
class CustomerVerifyDeliveryScanView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request):
        order_id = request.data.get("order_id")
        scanned_code = request.data.get("scanned_code")
        condition = request.data.get("condition", "ok")

        if not order_id or not scanned_code:
            return Response({"error": "Order ID and scanned code are required."}, status=400)

        try:
            order = Order.objects.select_for_update().get(pk=order_id, user=request.user)
        except (Order.DoesNotExist, ValueError):
            return Response({"error": "Invalid order."}, status=404)

        if str(scanned_code).strip().lower() != str(order.id).lower():
            return Response({"error": "This package does not belong to this order."}, status=400)

        if order.status != "shipped":
            return Response({"error": f"Order cannot be received. Current status: {order.status}."}, status=400)

        if order.confirmed_by_customer:
            return Response({"error": "This order has already been confirmed."}, status=400)

        now = timezone.now()
        
        # 1. Update the Order
        order.status = "delivered"
        order.delivered_at = now
        order.confirmed_by_customer = True
        order.delivery_condition = condition
        order.warranty_expires_at = now + timedelta(hours=order.warranty_hours)
        order.save(update_fields=["status", "delivered_at", "confirmed_by_customer", "delivery_condition", "warranty_expires_at"])

        # 2. If it's a replacement, complete the refund
        refund = order.refunds.filter(resolution_type="replacement").first()
        if refund:
            refund.status = "paid"
            refund.customer_confirmed_replacement = True
            refund.customer_confirmed_replacement_at = now
            refund.replacement_condition = condition
            refund.save(update_fields=["status", "customer_confirmed_replacement", "customer_confirmed_replacement_at", "replacement_condition"])

        return Response({
            "message": "Package verified successfully.",
            "verified": True,
            "order_id": str(order.id),
            "status": order.status,
            "is_replacement": bool(refund),
        }, status=200)
# ============================================================
# store/views.py  →  RefundScanProcessView
# ============================================================
class RefundScanProcessView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_orders"

    def post(self, request):
        order_id = request.data.get("order_id")
        action = request.data.get("action")
        scanned_code = request.data.get("scanned_code", "").strip()

        if not order_id or not action:
            return Response({"error": "Missing order ID or action."}, status=400)

        try:
            order = Order.objects.select_related("user").get(pk=order_id)
        except Order.DoesNotExist:
            return Response({"error": "Invalid Order ID."}, status=404)

        if scanned_code and scanned_code.lower() != str(order.id).lower():
            return Response({"error": "This package does not belong to this order."}, status=400)

        # 1. SHIPPER PICKS UP FROM CUSTOMER  (unchanged)
        if action == "pickup":
            if order.status != "refund_approved":
                return Response({"error": "Order is not approved for pickup yet."}, status=400)
            refund = order.refunds.filter(status="approved").first()
            if not refund:
                return Response({"error": "No approved refund found."}, status=400)

            order.status = "returning_to_store"
            order.return_pickup_scanned_at = timezone.now()
            order.shipped_by = request.user
            order.save(update_fields=["status", "return_pickup_scanned_at", "shipped_by"])

            refund.return_pickup_verified = True
            refund.return_pickup_verified_at = timezone.now()
            refund.save(update_fields=["return_pickup_verified", "return_pickup_verified_at"])
            return Response({"message": "Item picked up from customer. Returning to store."})

        # 2. STORE MANAGER RECEIVES ITEM
        elif action == "receive":
            # 🔥 FIX: Idempotency check. If it's already received, just return success!
            if order.status == "returned_to_store" or order.status == "processing":
                return Response({"message": "Item already received at store."})
                
            if order.status != "returning_to_store":
                return Response({"error": "Order is not in transit to store."}, status=400)

            refund = order.refunds.filter(status="approved").first()
            if not refund:
                return Response({"error": "No approved refund found."}, status=400)

            with transaction.atomic():
                # --- mark return received ---
                order.return_received_at = timezone.now()
                refund.store_received = True
                refund.store_received_at = timezone.now()

                if refund.resolution_type == "replacement":
                    # AUTOMATIC DISPATCH — ready for shipper
                    order.status = "processing"          
                    order.replacement_dispatched_at = timezone.now()
                    
                    # 🔥 CRITICAL FIX: Ensure these are reset so the customer MUST scan
                    order.confirmed_by_customer = False 
                    
                    refund.replacement_dispatched = True
                    refund.replacement_dispatched_at = timezone.now()
                    refund.customer_confirmed_replacement = False # 🔥 Ensure this is False

                    # Decrement stock
                    order_items = Order.objects.prefetch_related("items__image", "items__product").get(pk=refund.order_id)
                    for item in order_items.items.all():
                        if item.image:
                            item.image.stock = max(0, item.image.stock - item.quantity)
                            item.image.save(update_fields=["stock"])
                        else:
                            inv = getattr(item.product, "inventory", None)
                            if inv:
                                inv.stock = max(0, inv.stock - item.quantity)
                                inv.save(update_fields=["stock"])

                    from accounts.models import Notification
                    Notification.objects.create(
                        user=refund.user,
                        notification_type="refund",
                        title="Replacement On the Way",
                        message=f"Your returned item has arrived at the store. Your replacement for order #{refund.order_id} is now being prepared for dispatch.",
                        link=f"/refunds/{refund.id}",
                        metadata={"event": "replacement_auto_dispatched", "refund_id": str(refund.id)},
                        dedupe_key=f"replacement-auto-dispatched-{refund.id}",
                    )
                else:
                    order.status = "returned_to_store"

                order.save(update_fields=["status", "return_received_at", "replacement_dispatched_at", "confirmed_by_customer"])
                refund.save(update_fields=["store_received", "store_received_at", "replacement_dispatched", "replacement_dispatched_at", "customer_confirmed_replacement"])

            # 🔥 CRITICAL FIX: Return a success response so the frontend doesn't throw an error!
            return Response({
                "message": "Return received at store. Replacement automatically dispatched." 
                if refund.resolution_type == "replacement" 
                else "Return received at store. Ready for money refund."
            })

        # 3. STORE MANAGER PACKS REPLACEMENT  (legacy — no longer needed)
        elif action == "replace":
            return Response({
                "message": "Replacement is dispatched automatically when the return is received. No action needed."
            }, status=200)

        return Response({"error": "Invalid action."}, status=400)
# ============================================================
# PRODUCT ADVERTISEMENTS
# ============================================================
class ActiveAdvertisementListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        placement = request.query_params.get("placement", "home_featured")
        now = timezone.now()
        qs = (
            ProductAdvertisement.objects
            .select_related("product")
            .prefetch_related("product__images")
            .filter(
                placement=placement,
                is_active=True,
                starts_at__lte=now,
                ends_at__gte=now,
                product__is_active=True,
            )
            .order_by("-priority", "-created_at")
        )
        limit = int(request.query_params.get("limit", 10))
        return Response(
            ProductAdvertisementSerializer(
                qs[:limit], many=True, context={"request": request}
            ).data
        )


class AdminAdvertisementListCreateView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_products"
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        qs = ProductAdvertisement.objects.select_related("product").all()
        return Response(
            ProductAdvertisementSerializer(
                qs, many=True, context={"request": request}
            ).data
        )

    def post(self, request):
        s = ProductAdvertisementSerializer(
            data=request.data, context={"request": request}
        )
        s.is_valid(raise_exception=True)
        s.save(created_by=request.user)
        return Response(s.data, status=201)

class AdminAdvertisementDetailView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_products"
    # THIS IS CRITICAL FOR UPDATING ADS WITH IMAGES
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def patch(self, request, pk):
        ad = get_object_or_404(ProductAdvertisement, pk=pk)
        s = ProductAdvertisementSerializer(
            ad, data=request.data, partial=True, context={"request": request}
        )
        s.is_valid(raise_exception=True)
        s.save()
        return Response(s.data)

    def delete(self, request, pk):
        ad = get_object_or_404(ProductAdvertisement, pk=pk)
        ad.delete()
        return Response(status=204)


class AdminTimeDiscountDetailView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_products"

    def patch(self, request, pk):
        disc = get_object_or_404(ProductTimeDiscount, pk=pk)
        s = ProductTimeDiscountSerializer(disc, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        return Response(s.data)

    def delete(self, request, pk):
        disc = get_object_or_404(ProductTimeDiscount, pk=pk)
        disc.delete()
        return Response(status=204)
# ============================================================
# TIME-LIMITED % DISCOUNTS
# ============================================================
class ActiveTimeDiscountListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        now = timezone.now()
        qs = (
            ProductTimeDiscount.objects
            .select_related("product")
            .filter(
                is_active=True,
                starts_at__lte=now,
                ends_at__gte=now,
                product__is_active=True,
            )
        )
        return Response(
            ProductTimeDiscountSerializer(
                qs, many=True, context={"request": request}
            ).data
        )


class AdminTimeDiscountListCreateView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_products"

    def get(self, request):
        qs = ProductTimeDiscount.objects.select_related("product").all()
        product_id = request.query_params.get("product")
        if product_id:
            qs = qs.filter(product_id=product_id)
        return Response(
            ProductTimeDiscountSerializer(
                qs, many=True, context={"request": request}
            ).data
        )

    def post(self, request):
        data = request.data
        product_id = data.get("product")
        percent = data.get("percent_off")
        starts_at = data.get("starts_at")
        ends_at = data.get("ends_at")

        try:
            pct = Decimal(str(percent))
        except Exception:
            return Response({"error": "percent_off must be a number."}, status=400)

        if pct <= 0 or pct > 90:
            return Response(
                {"error": "percent_off must be between 0 and 90."}, status=400
            )

        if not product_id or not starts_at or not ends_at:
            return Response(
                {"error": "product, starts_at, and ends_at are required."},
                status=400,
            )

        from django.utils.dateparse import parse_datetime
        s_dt = parse_datetime(starts_at) if isinstance(starts_at, str) else starts_at
        e_dt = parse_datetime(ends_at) if isinstance(ends_at, str) else ends_at
        if not s_dt or not e_dt or e_dt <= s_dt:
            return Response({"error": "ends_at must be after starts_at."}, status=400)

        product = get_object_or_404(Product, pk=product_id)

        overlap = ProductTimeDiscount.objects.filter(
            product=product,
            is_active=True,
            starts_at__lt=e_dt,
            ends_at__gt=s_dt,
        ).exists()
        if overlap:
            return Response(
                {"error": "This product already has an overlapping discount window."},
                status=400,
            )

        disc = ProductTimeDiscount.objects.create(
            product=product,
            percent_off=pct,
            starts_at=s_dt,
            ends_at=e_dt,
            created_by=request.user,
        )
        return Response(
            ProductTimeDiscountSerializer(
                disc, context={"request": request}
            ).data,
            status=201,
        )
