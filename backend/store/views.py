from datetime import timedelta
from django.utils import timezone
from rest_framework import status
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from django.db.models import Q, Avg, Count
from django.shortcuts import get_object_or_404
import requests
from .models import (
    Category, Product, ProductImage, Inventory, Review,
    Cart, CartItem, Order, OrderItem, Refund,
    ChatThread, ChatMessage, ProductView,
    ProductVariant, ProductMedia,                 # ← ADD
)
from .serializers import (
    CategorySerializer, CategoryWriteSerializer,
    ProductListSerializer, ProductDetailSerializer, ProductWriteSerializer,
    ProductImageSerializer, InventorySerializer, ReviewSerializer,
    CartItemSerializer, OrderSerializer, OrderItemSerializer,
    RefundSerializer, ChatThreadSerializer, ChatMessageSerializer,
    ProductVariantSerializer, ProductMediaSerializer,   # ← ADD
)
from accounts.permissions import HasPermCode
from django.db import transaction
from django.conf import settings
from payments.chapa import initialize_payment, verify_payment
import base64
import io
import imagehash
from PIL import Image




# ============================================================
# PUBLIC READ
# ============================================================
class CategoryListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        qs = Category.objects.filter(is_active=True)
        return Response(CategorySerializer(qs, many=True).data)




class ProductListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        # 1. Base queryset (include inventory for availability)
        qs = Product.objects.all().select_related(
            "category", "inventory"
        ).prefetch_related("images", "reviews")

        # 2. ONLY show inactive products to managers
        is_manager = (
            request.user.is_authenticated 
            and request.user.role 
            and request.user.role.name in ["admin", "store_manager", "order_manager"]
        )
        
        if not is_manager:
            # Customers only see active products
            qs = qs.filter(is_active=True)

        # 3. Apply existing filters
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
# ============================================================
# PUBLIC READ
# ============================================================
class ProductDetailView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug):
        try:
            # 1. Check if the user is a manager
            is_manager = (
                request.user.is_authenticated 
                and request.user.role 
                and request.user.role.name in ["admin", "store_manager", "order_manager"]
            )
            
            # 2. Build the query
            qs = Product.objects.select_related("category", "inventory").prefetch_related("images", "reviews__user")
            
            if is_manager:
                # Managers can view ANY product (active or inactive)
                product = qs.get(slug=slug)
            else:
                # Customers can only view ACTIVE products
                product = qs.get(slug=slug, is_active=True)

        except Product.DoesNotExist:
            return Response({"error": "Product not found."}, status=404)

        # ---- LOG THE VIEW (Browsing History) ----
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
        try:
            img.image.delete(save=False)
        except Exception:
            pass
        img.delete()
        return Response(status=204)


# ============================================================
# INVENTORY
# ============================================================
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
    permission_classes = [IsAuthenticated]

    def get(self, request):
        cart = get_or_create_cart(request.user)
        items = cart.items.select_related("product").all()
        return Response({
            "items": CartItemSerializer(items, many=True, context={"request": request}).data,
            "total": sum(i.subtotal for i in items),
        })

    def post(self, request):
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
        if qty < 1:
            return Response({"error": "Quantity must be at least 1."}, status=400)

        try:
            product = Product.objects.select_related("inventory").get(
                pk=pid, is_active=True
            )
        except Product.DoesNotExist:
            return Response({"error": "Product not found."}, status=404)

        inv = getattr(product, "inventory", None)
        stock = inv.stock if inv else 0
        if stock == 0:
            return Response({"error": "Product is out of stock."}, status=400)

        ci, created = CartItem.objects.get_or_create(
            cart=cart, product=product, defaults={"quantity": 0}
        )
        new_qty = ci.quantity + qty
        if new_qty > stock:
            return Response(
                {"error": f"Only {stock} available in stock."},
                status=400,
            )
        ci.quantity = new_qty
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
            ci = CartItem.objects.select_related("product").get(pk=item_id, cart=cart)
        except CartItem.DoesNotExist:
            return Response({"error": "Item not in cart."}, status=404)

        qty = request.data.get("quantity")
        if qty is not None:
            qty = int(qty)
            if qty < 1:
                ci.delete()
                return Response(status=204)

            inv = getattr(ci.product, "inventory", None)
            stock = inv.stock if inv else 0
            if qty > stock:
                return Response(
                    {"error": f"Only {stock} available in stock."},
                    status=400,
                )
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
# ORDERS (customer)
# ============================================================
class OrderCreateView(APIView):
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
        return Response(
            OrderSerializer(qs, many=True, context={"request": request}).data
        )


class OrderDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        try:
            order = request.user.orders.prefetch_related("items").get(pk=pk)
        except Order.DoesNotExist:
            return Response({"error": "Not found."}, status=404)
        return Response(
            OrderSerializer(order, context={"request": request}).data
        )

    def delete(self, request, pk):
        try:
            order = request.user.orders.get(pk=pk)
        except Order.DoesNotExist:
            return Response({"error": "Order not found."}, status=404)

        if order.status != "canceled":
            return Response(
                {"error": "Only canceled orders can be deleted."},
                status=400,
            )

        order.delete()
        return Response(status=204)


class OrderCancelView(APIView):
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


# ============================================================
# REFUND REQUEST (customer)
# ============================================================
REFUND_ALLOWED_REASONS = ["unfunctional", "wrong_item"]


class OrderRefundRequestView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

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
                {"error": "Refunds only for delivered orders."}, status=400
            )

        reason_type = (request.data.get("reason_type") or "").strip()
        if reason_type not in REFUND_ALLOWED_REASONS:
            return Response(
                {
                    "error": (
                        "Refund reason must be 'unfunctional' or 'wrong_item'. "
                        "Physical damage is not a refund reason."
                    )
                },
                status=400,
            )

        reason = (request.data.get("reason") or "").strip()
        if not reason:
            return Response({"error": "Reason is required."}, status=400)

        proof = request.FILES.get("proof_image")

        refund = Refund.objects.create(
            order=order,
            user=request.user,
            reason=reason,
            reason_type=reason_type,
            amount=order.total_amount,
            proof_image=proof,
        )

        ChatThread.objects.get_or_create(
            refund=refund,
            defaults={"customer": request.user},
        )

        order.status = "refund_requested"
        order.save(update_fields=["status"])

        return Response(RefundSerializer(refund).data, status=201)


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
            return Response({"error": "Missing tx_ref/trx_ref"}, status=400)

        result = verify_payment(tx_ref)

        if (
            result.get("status") == "success"
            and isinstance(result.get("data"), dict)
            and result["data"].get("status") == "success"
        ):
            try:
                order = Order.objects.get(chapa_tx_ref=tx_ref)
            except Order.DoesNotExist:
                return Response({"error": "Order not found"}, status=404)

            if order.status == "pending":
                order.status = "paid"
                order.paid_at = timezone.now()
                order.payment_reference = result["data"].get("reference", "")
                order.save(
                    update_fields=["status", "paid_at", "payment_reference"]
                )

                for item in order.items.select_related("product"):
                    inv = getattr(item.product, "inventory", None)
                    if inv:
                        inv.stock = max(0, inv.stock - item.quantity)
                        inv.save(update_fields=["stock"])

                CartItem.objects.filter(cart__user=order.user).delete()

            return Response({"status": "paid", "order_id": str(order.id)})

        return Response({"status": "not_paid", "raw": result})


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
            {"error": "Order managers cannot modify order status."},
            status=403,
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
            new_order_status = "refunded"
        elif action == "reject":
            refund.status = "rejected"
            new_order_status = "delivered"
        else:
            refund.status = "paid"
            new_order_status = "refunded"

        refund.review_note = note
        refund.reviewed_by = request.user
        refund.reviewed_at = timezone.now()
        refund.save()

        Order.objects.filter(pk=refund.order_id).update(status=new_order_status)

        refund.refresh_from_db()

        return Response(RefundSerializer(refund).data)


# ============================================================
# SHIPPING MONITORING (read-only)
# ============================================================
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


class AdminShippingEnsureView(APIView):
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

        if order.status not in ["paid", "processing", "shipped"]:
            return Response({"error": "Order cannot be confirmed."}, status=400)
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
        order.warranty_expires_at = delivered_at + timedelta(
            hours=order.warranty_hours
        )
        order.save(update_fields=[
            "status", "delivered_at", "confirmed_by_customer",
            "delivery_condition", "delivery_condition_note",
            "warranty_expires_at", "updated_at",
        ])
        return Response(OrderSerializer(order, context={"request": request}).data)


# ============================================================
# CHAT (customer + order manager)
# ============================================================
class RefundChatView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def _get_refund_for_user(self, request, refund_id):
        try:
            refund = Refund.objects.select_related("user", "order").get(pk=refund_id)
        except Refund.DoesNotExist:
            return None, Response({"error": "Refund not found."}, status=404)

        user = request.user
        role_name = user.role.name if user.role else None

        if role_name == "customer":
            if refund.user_id != user.id:
                return None, Response({"error": "Not allowed."}, status=403)
        elif role_name == "order_manager":
            pass
        else:
            return None, Response({"error": "Not allowed."}, status=403)

        return refund, None

    def get(self, request, refund_id):
        refund, err = self._get_refund_for_user(request, refund_id)
        if err:
            return err

        thread, _ = ChatThread.objects.get_or_create(
            refund=refund,
            defaults={"customer": refund.user},
        )

        role_name = request.user.role.name if request.user.role else None
        if role_name == "order_manager" and thread.status == "queued":
            thread.assigned_manager = request.user
            thread.status = "active"
            thread.save(update_fields=["assigned_manager", "status"])

        return Response(
            ChatThreadSerializer(thread, context={"request": request}).data
        )

    def post(self, request, refund_id):
        refund, err = self._get_refund_for_user(request, refund_id)
        if err:
            return err

        thread, _ = ChatThread.objects.get_or_create(
            refund=refund,
            defaults={"customer": refund.user},
        )

        role_name = request.user.role.name if request.user.role else None
        if role_name == "order_manager" and thread.status == "queued":
            thread.assigned_manager = request.user
            thread.status = "active"
            thread.save(update_fields=["assigned_manager", "status"])

        text = (request.data.get("text") or "").strip()
        image = request.FILES.get("image")

        if not text and not image:
            return Response(
                {"error": "Message must have text or an image."},
                status=400,
            )

        msg = ChatMessage.objects.create(
            thread=thread,
            sender=request.user,
            text=text,
            image=image,
        )
        return Response(
            ChatMessageSerializer(msg, context={"request": request}).data,
            status=201,
        )


class ManagerChatQueueView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_refunds"

    def get(self, request):
        scope = request.query_params.get("scope", "queue")

        if scope == "mine":
            qs = ChatThread.objects.filter(assigned_manager=request.user)
        elif scope == "active":
            qs = ChatThread.objects.filter(status="active")
        elif scope == "closed":
            qs = ChatThread.objects.filter(status="closed")
        elif scope == "all":
            qs = ChatThread.objects.all()
        else:
            qs = ChatThread.objects.filter(status="queued")

        qs = qs.select_related(
            "customer", "refund", "refund__order", "assigned_manager"
        ).order_by("-updated_at")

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

    def get(self, request, thread_id):
        thread = self.get_thread(thread_id)

        if thread.status == "queued":
            thread.assigned_manager = request.user
            thread.status = "active"
            thread.save(update_fields=["assigned_manager", "status"])

        return Response(
            ChatThreadSerializer(thread, context={"request": request}).data
        )

    def post(self, request, thread_id):
        thread = self.get_thread(thread_id)

        if thread.status == "queued":
            thread.assigned_manager = request.user
            thread.status = "active"
            thread.save(update_fields=["assigned_manager", "status"])

        text = (request.data.get("text") or "").strip()
        image = request.FILES.get("image")

        if not text and not image:
            return Response(
                {"error": "Message must have text or an image."},
                status=400,
            )

        msg = ChatMessage.objects.create(
            thread=thread,
            sender=request.user,
            text=text,
            image=image,
        )
        return Response(
            ChatMessageSerializer(msg, context={"request": request}).data,
            status=201,
        )


class RefundChatCloseView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_refunds"

    def post(self, request, refund_id):
        try:
            refund = Refund.objects.get(pk=refund_id)
        except Refund.DoesNotExist:
            return Response({"error": "Refund not found."}, status=404)

        try:
            thread = ChatThread.objects.get(refund=refund)
        except ChatThread.DoesNotExist:
            return Response({"error": "Chat thread not found."}, status=404)

        if thread.assigned_manager and thread.assigned_manager_id != request.user.id:
            return Response(
                {"error": "Only the assigned manager can close this chat."},
                status=403,
            )

        thread.status = "closed"
        thread.save(update_fields=["status", "updated_at"])

        ChatMessage.objects.create(
            thread=thread,
            sender=request.user,
            text="This conversation has been closed by the order manager. "
                 "You can reopen it if you have more questions.",
        )

        return Response(
            ChatThreadSerializer(thread, context={"request": request}).data
        )


class RefundChatReopenView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, refund_id):
        try:
            refund = Refund.objects.select_related("user").get(pk=refund_id)
        except Refund.DoesNotExist:
            return Response({"error": "Refund not found."}, status=404)

        if refund.user_id != request.user.id:
            return Response({"error": "Not allowed."}, status=403)

        if refund.status in ("rejected", "paid"):
            return Response(
                {"error": "This refund is already finalized."},
                status=400,
            )

        try:
            thread = ChatThread.objects.get(refund=refund)
        except ChatThread.DoesNotExist:
            return Response({"error": "Chat thread not found."}, status=404)

        if thread.status != "closed":
            return Response(
                {"error": "This chat is already open."}, status=400
            )

        thread.status = "queued"
        thread.assigned_manager = None
        thread.save(update_fields=["status", "assigned_manager", "updated_at"])

        ChatMessage.objects.create(
            thread=thread,
            sender=request.user,
            text="Customer reopened this conversation.",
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
class ProductVariantWriteView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = "manage_products"

    def post(self, request, pk):
        product = get_object_or_404(Product, pk=pk)
        s = ProductVariantSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        s.save(product=product)
        return Response(s.data, status=201)

    def patch(self, request, pk, variant_id):
        variant = get_object_or_404(ProductVariant, pk=variant_id, product__pk=pk)
        s = ProductVariantSerializer(variant, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        return Response(s.data)

    def delete(self, request, pk, variant_id):
        variant = get_object_or_404(ProductVariant, pk=variant_id, product__pk=pk)
        variant.delete()
        return Response(status=204)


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
            ProductMedia.objects.filter(product=product, is_primary=True).update(
                is_primary=False
            )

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

class SearchByImageAPIView(APIView):
    permission_classes = [AllowAny]
    parser_classes = [JSONParser]

    def post(self, request):
        base64_image = request.data.get("image")
        if not base64_image:
            return Response({"error": "No image provided."}, status=400)

        try:
            format, imgstr = base64_image.split(';base64,')
            image_bytes = base64.b64decode(imgstr)
        except Exception:
            return Response({"error": "Invalid image format."}, status=400)

        try:
            # 1. Normalize the uploaded image
            uploaded_img = Image.open(io.BytesIO(image_bytes)).convert('RGB')
            uploaded_img = uploaded_img.resize((64, 64), Image.Resampling.LANCZOS)
            uploaded_hash = imagehash.phash(uploaded_img)
            
            # Get average color
            small = uploaded_img.resize((1, 1), Image.Resampling.LANCZOS)
            uploaded_rgb = small.getpixel((0, 0))

            # 2. Fetch ONLY products with a valid hex hash string
            products = Product.objects.filter(
                is_active=True,
                image_hash__isnull=False,
            ).exclude(image_hash="").exclude(image_hash="None")

            print(f"\n--- VISUAL SEARCH ---")
            print(f"Uploaded Hash: {uploaded_hash} | RGB: {uploaded_rgb}")
            print(f"Products to check: {products.count()}")

            best_match = None
            best_score = float('inf')

            for product in products:
                try:
                    # Reject invalid hashes
                    if not product.image_hash or len(product.image_hash) < 10:
                        continue

                    prod_hash = imagehash.hex_to_hash(product.image_hash)
                    hash_diff = uploaded_hash - prod_hash

                    # Get product image
                    media = product.media.filter(media_type="image", is_primary=True).first()
                    img_field = media.file if media else None
                    if not img_field:
                        img = product.images.filter(is_primary=True).first() or product.images.first()
                        img_field = img.image if img else None

                    if not img_field:
                        continue

                    # Download from Cloudinary or open locally
                    if hasattr(img_field, 'url') and str(img_field.url).startswith('http'):
                        r = requests.get(img_field.url, timeout=10)
                        r.raise_for_status()
                        p_img = Image.open(BytesIO(r.content)).convert('RGB')
                    else:
                        with img_field.open('rb') as f:
                            p_img = Image.open(f).convert('RGB')

                    p_img = p_img.resize((64, 64), Image.Resampling.LANCZOS)
                    p_small = p_img.resize((1, 1), Image.Resampling.LANCZOS)
                    p_rgb = p_small.getpixel((0, 0))

                    color_diff = sum((a - b) ** 2 for a, b in zip(uploaded_rgb, p_rgb)) ** 0.5

                    # Combined score
                    score = (hash_diff * 0.4) + (color_diff * 0.6)

                    print(f"{product.name[:15]:<15} | HashDiff: {hash_diff:<4} | ColorDiff: {color_diff:<6.1f} | Score: {score:.1f}")

                    if score < best_score:
                        best_score = score
                        best_match = product
                except Exception as e:
                    print(f"Skipping {product.name}: {e}")
                    continue

            # ALWAYS return a Response
            if best_match and best_score <= 60:
                print(f"--> MATCH: {best_match.name} (Score: {best_score:.1f})\n")
                return Response({
                    "matched_product_slug": best_match.slug,
                    "product_name": best_match.name,
                })

            print(f"--> NO MATCH (Best: {best_score})\n")
            return Response({
                "message": "No visually matching products found."
            }, status=200)

        except Exception as e:
            print(f"FATAL ERROR: {e}\n")
            return Response({"error": str(e)}, status=500)