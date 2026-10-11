from datetime import timedelta
from django.utils import timezone
from rest_framework import status
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from django.db.models import Q, Avg, Count
from django.shortcuts import get_object_or_404 
from .models import Category, Product, ProductImage, Inventory, Review
from .serializers import (
    CategorySerializer, CategoryWriteSerializer,
    ProductListSerializer, ProductDetailSerializer, ProductWriteSerializer,
    ProductImageSerializer, InventorySerializer, ReviewSerializer,
)

from accounts.permissions import HasPermCode

from django.db import transaction
from django.conf import settings
from .models import Cart, CartItem, Order, OrderItem, Refund
from .serializers import (
    CartItemSerializer, OrderSerializer, OrderItemSerializer, RefundSerializer,
)
from payments.chapa import initialize_payment, verify_payment
import uuid as uuid_lib

class CategoryListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        qs = Category.objects.filter(is_active=True)
        return Response(CategorySerializer(qs, many=True).data)


class ProductListView(APIView):
    """
    GET /api/store/products/
      ?search=phone
      ?category=<slug>
      ?min_price=100&max_price=500
      ?sort=price_asc|price_desc|newest|rating
      ?min_rating=4
      ?in_stock=true
    """
    permission_classes = [AllowAny]

    def get(self, request):
        qs = Product.objects.filter(is_active=True).select_related(
            "category"
        ).prefetch_related("images", "reviews")

        q = request.query_params.get("search")
        if q:
            qs = qs.filter(
                Q(name__icontains=q) |
                Q(description__icontains=q) |
                Q(brand__icontains=q) |
                Q(tags__icontains=q)
            )

        cat = request.query_params.get("category")
        if cat:
            qs = qs.filter(category__slug=cat)

        min_p = request.query_params.get("min_price")
        max_p = request.query_params.get("max_price")
        if min_p:
            qs = qs.filter(price__gte=min_p)
        if max_p:
            qs = qs.filter(price__lte=max_p)

        sort = request.query_params.get("sort", "newest")
        if sort == "price_asc":
            qs = qs.order_by("price")
        elif sort == "price_desc":
            qs = qs.order_by("-price")
        elif sort == "rating":
            qs = qs.annotate(avg_rating=Avg("reviews__rating")).order_by("-avg_rating")
        else:
            qs = qs.order_by("-created_at")

        if request.query_params.get("in_stock") == "true":
            qs = qs.filter(inventory__stock__gt=0)

        min_rating = request.query_params.get("min_rating")
        if min_rating:
            qs = qs.annotate(avg_rating=Avg("reviews__rating")).filter(
                avg_rating__gte=min_rating
            )

        # Pagination
        page = int(request.query_params.get("page", 1))
        size = int(request.query_params.get("page_size", 12))
        start, end = (page - 1) * size, page * size

        total = qs.count()
        items = qs[start:end]

        return Response({
            "count": total,
            "page": page,
            "page_size": size,
            "results": ProductListSerializer(
                items, many=True, context={"request": request}
            ).data,
        })


class ProductDetailView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug):
        try:
            product = Product.objects.select_related(
                "category"
            ).prefetch_related("images", "reviews__user").get(slug=slug, is_active=True)
        except Product.DoesNotExist:
            return Response({"error": "Product not found."}, status=404)

        data = ProductDetailSerializer(product, context={"request": request}).data
        data["reviews"] = ReviewSerializer(
            product.reviews.all(), many=True
        ).data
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


# ---------------- Categories: write ----------------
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


# ---------------- Products: write ----------------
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
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_products"
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def patch(self, request, pk):
        product = get_object_or_404(Product, pk=pk)
        s = ProductWriteSerializer(product, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        return Response(
            ProductDetailSerializer(product, context={"request": request}).data
        )

    def delete(self, request, pk):
        product = get_object_or_404(Product, pk=pk)
        product.delete()
        return Response(status=204)


# ---------------- Product images ----------------
class ProductImageUploadView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_products"
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, pk):
        product = get_object_or_404(Product, pk=pk)
        image = request.FILES.get("image")
        if not image:
            return Response({"error": "No image uploaded."}, status=400)

        is_primary = request.data.get("is_primary") in ["true", "True", True]
        if is_primary:
            ProductImage.objects.filter(product=product, is_primary=True).update(
                is_primary=False
            )
        img = ProductImage.objects.create(
            product=product,
            image=image,
            alt_text=request.data.get("alt_text", ""),
            is_primary=is_primary,
        )
        return Response(
            ProductImageSerializer(img, context={"request": request}).data,
            status=201,
        )


class ProductImageDeleteView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_products"

    def delete(self, request, pk, image_id):
        img = get_object_or_404(ProductImage, pk=image_id, product__pk=pk)
        img.delete()
        return Response(status=204)


# ---------------- Inventory ----------------
class InventoryListView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_inventory"

    def get(self, request):
        qs = Inventory.objects.select_related("product").all().order_by(
            "stock", "product__name"
        )
        low_only = request.query_params.get("low_only")
        if low_only == "true":
            qs = [i for i in qs if i.is_low]
        return Response(InventorySerializer(qs, many=True).data)

class InventoryUpdateView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_inventory"

    def patch(self, request, pk):
        # Use get_object_or_404 to handle missing inventory gracefully
        inv = get_object_or_404(Inventory, pk=pk)
        
        stock = request.data.get("stock")
        reorder = request.data.get("reorder_level")

        if stock is not None:
            try:
                stock_val = int(stock)
                if stock_val < 0:
                    return Response({"error": "Stock cannot be negative."}, status=400)
                inv.stock = stock_val
            except (ValueError, TypeError):
                return Response({"error": "Stock must be a valid integer."}, status=400)

        if reorder is not None:
            try:
                reorder_val = int(reorder)
                if reorder_val < 0:
                    return Response({"error": "Reorder level cannot be negative."}, status=400)
                inv.reorder_level = reorder_val
            except (ValueError, TypeError):
                return Response({"error": "Reorder level must be a valid integer."}, status=400)

        inv.save()
        return Response(InventorySerializer(inv).data)
# ============================================================
# CART
# ============================================================
def get_or_create_cart(user):
    cart, _ = Cart.objects.get_or_create(user=user)
    return cart


class CartView(APIView):
    """GET the user's cart. POST merge items (from guest localStorage)."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        cart = get_or_create_cart(request.user)
        items = cart.items.select_related("product").all()
        return Response({
            "items": CartItemSerializer(items, many=True, context={"request": request}).data,
            "total": sum(i.subtotal for i in items),
        })

    def post(self, request):
        """Merge guest items: {items: [{productId, quantity}, ...]}"""
        cart = get_or_create_cart(request.user)
        guest_items = request.data.get("items") or []
        merged = 0

        for it in guest_items:
            pid = it.get("productId") or it.get("product_id")
            qty = int(it.get("quantity", 1))
            if not pid or qty < 1:
                continue
            try:
                product = Product.objects.get(pk=pid, is_active=True)
            except Product.DoesNotExist:
                continue
            ci, created = CartItem.objects.get_or_create(
                cart=cart, product=product, defaults={"quantity": qty}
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
        qty = int(request.data.get("quantity", 1))
        try:
            product = Product.objects.get(pk=pid, is_active=True)
        except Product.DoesNotExist:
            return Response({"error": "Product not found."}, status=404)

        ci, created = CartItem.objects.get_or_create(
            cart=cart, product=product, defaults={"quantity": qty}
        )
        if not created:
            ci.quantity += qty
            ci.save()

        items = cart.items.select_related("product").all()
        return Response({
            "items": CartItemSerializer(items, many=True, context={"request": request}).data,
            "total": sum(i.subtotal for i in items),
        })


class CartItemUpdateView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, item_id):
        cart = get_or_create_cart(request.user)
        try:
            ci = CartItem.objects.get(pk=item_id, cart=cart)
        except CartItem.DoesNotExist:
            return Response({"error": "Item not in cart."}, status=404)

        qty = request.data.get("quantity")
        if qty is not None:
            qty = int(qty)
            if qty < 1:
                ci.delete()
                return Response(status=204)
            ci.quantity = qty
            ci.save()

        items = cart.items.select_related("product").all()
        return Response({
            "items": CartItemSerializer(items, many=True, context={"request": request}).data,
            "total": sum(i.subtotal for i in items),
        })

    def delete(self, request, item_id):
        cart = get_or_create_cart(request.user)
        CartItem.objects.filter(pk=item_id, cart=cart).delete()
        return Response(status=204)


# ============================================================
# ORDERS
# ============================================================
class OrderCreateView(APIView):
    """
    Creates an order from the current cart and returns the Chapa checkout URL.
    Body: {full_name, phone, shipping_address, note}
    """
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request):
        if request.user.is_blocked:
            return Response({"error": "Your account is blocked."}, status=403)
        if not request.user.is_profile_complete:
            return Response({"error": "Complete your profile first."}, status=403)

        cart = get_or_create_cart(request.user)
        items = list(cart.items.select_related("product"))
        if not items:
            return Response({"error": "Cart is empty."}, status=400)

        # Validate stock
        for ci in items:
            inv = getattr(ci.product, "inventory", None)
            stock = inv.stock if inv else 0
            if stock < ci.quantity:
                return Response(
                    {"error": f"Not enough stock for {ci.product.name}."},
                    status=400,
                )

        full_name = request.data.get("full_name", "").strip()
        phone = request.data.get("phone", "").strip()
        address = request.data.get("shipping_address", "").strip()
        note = request.data.get("note", "").strip()

        if not full_name or not phone or not address:
            return Response(
                {"error": "Full name, phone, and shipping address are required."},
                status=400,
            )

        total = sum(ci.subtotal for ci in items)
        order = Order.objects.create(
            user=request.user,
            full_name=full_name,
            phone=phone,
            shipping_address=address,
            note=note,
            total_amount=total,
            status="pending",
        )

        for ci in items:
            OrderItem.objects.create(
                order=order,
                product=ci.product,
                product_name=ci.product.name,
                unit_price=ci.product.current_price,
                quantity=ci.quantity,
            )

        # Call Chapa
        result = initialize_payment(
            order=order,
            user=request.user,
            callback_url=settings.CHAPA_CALLBACK_URL,
            return_url=settings.CHAPA_RETURN_URL,
        )

        if result.get("status") != "success":
            order.delete()
            return Response(
                {"error": result.get("message", "Could not start payment.")},
                status=400,
            )

        order.chapa_tx_ref = result["tx_ref"]
        order.chapa_checkout_url = result["checkout_url"]
        order.save(update_fields=["chapa_tx_ref", "chapa_checkout_url"])

        return Response(
            {
                "order": OrderSerializer(order, context={"request": request}).data,
                "checkout_url": result["checkout_url"],
            },
            status=201,
        )


class MyOrdersView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        qs = request.user.orders.prefetch_related("items").all()
        return Response(OrderSerializer(qs, many=True, context={"request": request}).data)


class OrderDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        try:
            order = request.user.orders.prefetch_related("items").get(pk=pk)
        except Order.DoesNotExist:
            return Response({"error": "Not found."}, status=404)
        return Response(OrderSerializer(order, context={"request": request}).data)


class OrderCancelView(APIView):
    """Customer cancels their own pending order."""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        try:
            order = request.user.orders.get(pk=pk)
        except Order.DoesNotExist:
            return Response({"error": "Not found."}, status=404)
        if order.status not in ["pending", "paid", "processing"]:
            return Response({"error": "Order cannot be canceled now."}, status=400)
        order.status = "canceled"
        order.save(update_fields=["status"])
        return Response(OrderSerializer(order, context={"request": request}).data)


class OrderRefundRequestView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def post(self, request, pk):
        try:
            order = request.user.orders.get(pk=pk)
        except Order.DoesNotExist:
            return Response({"error": "Not found."}, status=404)

        # Only allow refund if warranty is active
        if not order.warranty_active:
            return Response(
                {"error": "Warranty expired. Refund window closed."},
                status=400,
            )

        if order.status not in ["delivered"]:
            return Response(
                {"error": "Refunds only for delivered orders."}, status=400
            )

        reason = request.data.get("reason", "").strip()
        if not reason:
            return Response({"error": "Reason is required."}, status=400)

        proof = request.FILES.get("proof_image")

        refund = Refund.objects.create(
            order=order,
            user=request.user,
            reason=reason,
            amount=order.total_amount,
            proof_image=proof,
        )
        order.status = "refund_requested"
        order.save(update_fields=["status"])
        return Response(RefundSerializer(refund).data, status=201)


# ============================================================
# CHAPA VERIFY (called by return_url redirect + webhook)
# ============================================================
class ChapaVerifyView(APIView):
    """
    GET /api/store/payments/verify/?tx_ref=order-<uuid>
    Called after the user comes back from Chapa.

    Accepts either:
    - ?tx_ref=...  (server-to-server webhook style)
    - ?trx_ref=... (browser redirect after payment)
    """
    permission_classes = [AllowAny]

    def get(self, request):
        #  Accept both parameter names — Chapa uses "trx_ref" in redirects
        tx_ref = (
            request.query_params.get("tx_ref")
            or request.query_params.get("trx_ref")
            or ""
        )

        if not tx_ref:
            return Response({"error": "Missing tx_ref/trx_ref"}, status=400)

        result = verify_payment(tx_ref)

        # Chapa verify response: { status: "success", data: { status: "success", ... } }
        if (
            result.get("status") == "success"
            and isinstance(result.get("data"), dict)
            and result["data"].get("status") == "success"
        ):
            try:
                order = Order.objects.get(chapa_tx_ref=tx_ref)
            except Order.DoesNotExist:
                return Response({"error": "Order not found"}, status=404)

            # Only apply once
            if order.status == "pending":
                order.status = "paid"
                order.paid_at = timezone.now()
                order.payment_reference = result["data"].get("reference", "")
                order.save(
                    update_fields=["status", "paid_at", "payment_reference"]
                )

                # Deduct stock
                for item in order.items.select_related("product"):
                    inv = getattr(item.product, "inventory", None)
                    if inv:
                        inv.stock = max(0, inv.stock - item.quantity)
                        inv.save(update_fields=["stock"])

                # Clear the user's cart
                CartItem.objects.filter(cart__user=order.user).delete()

            return Response({"status": "paid", "order_id": str(order.id)})

        return Response({"status": "not_paid", "raw": result})



# ============================================================
# ORDER MANAGER
# ============================================================
def _is_staff_of(request, roles):
    """Utility: role check."""
    r = request.user.role
    return bool(r and r.name in roles)


class AdminOrderListView(APIView):
    """
    List all orders (staff).
    ?status=paid|processing|shipped|delivered|all
    ?q=email or order id prefix
    """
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
    """Staff can only CANCEL orders. All other transitions are customer or system driven."""
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_orders"

    ALLOWED_TRANSITIONS = {
        "pending":    ["canceled"],
        "paid":       ["canceled"],
        "processing": ["canceled"],
        "shipped":    [],          # customer confirms
        "delivered":  [],
        "refund_requested": ["refunded"],   # via RefundReviewView only
        "canceled":   [],
        "refunded":   [],
    }

    def post(self, request, pk):
        order = get_object_or_404(Order, pk=pk)
        new_status = request.data.get("status", "")

        allowed = self.ALLOWED_TRANSITIONS.get(order.status, [])
        if new_status not in allowed:
            return Response(
                {
                    "error": f"Cannot move {order.status} → {new_status}.",
                    "allowed": allowed,
                },
                status=400,
            )

        order.status = new_status
        order.save(update_fields=["status", "updated_at"])

        return Response(OrderSerializer(order, context={"request": request}).data)
# ============================================================
# REFUNDS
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


class AdminRefundReviewView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_refunds"

    def post(self, request, pk):
        refund = get_object_or_404(Refund, pk=pk)
        action = request.data.get("action")
        note = request.data.get("note", "")

        if action not in ["approve", "reject", "paid"]:
            return Response({"error": "Invalid action."}, status=400)

        if action == "approve":
            refund.status = "approved"
        elif action == "reject":
            refund.status = "rejected"
        elif action == "paid":
            refund.status = "paid"

        refund.review_note = note
        refund.reviewed_by = request.user
        refund.reviewed_at = timezone.now()
        refund.save()

        # Reflect on order
        if action == "paid":
            refund.order.status = "refunded"
            refund.order.save(update_fields=["status"])
        elif action == "reject":
            refund.order.status = "delivered"
            refund.order.save(update_fields=["status"])

        return Response(RefundSerializer(refund).data)


# ============================================================
# SHIPPING — REVIEW & ENSURE
# ============================================================
class AdminShippingReviewView(APIView):
    """
    Orders paid but NOT yet delivered by the customer.
    Query: ?hours=24
    """
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "review_shipping"

    def get(self, request):
        hours = int(request.query_params.get("hours", 24))
        cutoff = timezone.now() - timedelta(hours=hours)

        qs = (
            Order.objects.filter(status="paid")
            .filter(paid_at__lt=cutoff)          # ← use paid_at
            .filter(confirmed_by_customer=False)
            .select_related("user")
            .prefetch_related("items")
            .order_by("paid_at")
        )
        return Response(
            OrderSerializer(qs, many=True, context={"request": request}).data
        )


class AdminShippingEnsureView(APIView):
    """Read-only: shows orders paid but not yet confirmed by customer."""
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "ensure_shipping"

    def get(self, request):
        qs = (
            Order.objects.filter(status="paid", confirmed_by_customer=False)
            .select_related("user")
            .prefetch_related("items")
            .order_by("-paid_at")
        )
        return Response(
            OrderSerializer(qs, many=True, context={"request": request}).data
        )
    

class OrderConfirmDeliveryView(APIView):
    """Customer confirms delivery + chooses the delivery time."""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        try:
            order = request.user.orders.get(pk=pk)
        except Order.DoesNotExist:
            return Response({"error": "Order not found."}, status=404)

        if order.status not in ["paid", "processing", "shipped"]:
            return Response(
                {"error": "Order cannot be confirmed at this stage."},
                status=400,
            )

        if order.confirmed_by_customer:
            return Response(
                {"error": "Delivery already confirmed."}, status=400
            )

        # ✅ Use the customer-selected time (ISO string)
        when = request.data.get("when")
        if when:
            try:
                from django.utils.dateparse import parse_datetime
                delivered_at = parse_datetime(when) or timezone.now()
            except Exception:
                delivered_at = timezone.now()
        else:
            delivered_at = timezone.now()

        # Safety: don't allow future timestamps
        if delivered_at > timezone.now():
            delivered_at = timezone.now()

        order.delivered_at = delivered_at
        order.confirmed_by_customer = True
        order.status = "delivered"
        order.warranty_expires_at = delivered_at + timedelta(
            hours=order.warranty_hours
        )
        order.save(update_fields=[
            "status", "delivered_at", "confirmed_by_customer",
            "warranty_expires_at", "updated_at",
        ])

        return Response(
            OrderSerializer(order, context={"request": request}).data
        )