# store/supplier_views.py

import uuid
from decimal import Decimal

from django.conf import settings
from django.db import transaction
from django.db.models import F
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import (
    SupplierConnection,
    SupplierProduct,
    ProductImage,
    Inventory,
)
from .supplier_api import SupplierAPI, SupplierAPIError
from .supplier_serializers import (
    SupplierConnectionSerializer,
    SupplierProductSerializer,
)


def supplier_client():
    return SupplierAPI()


def response_error(exc):
    return Response(
        {"detail": str(exc)},
        status=status.HTTP_502_BAD_GATEWAY,
    )


def get_results(data):
    if isinstance(data, list):
        return data
    if isinstance(data, dict):
        for key in ("results", "items", "products", "data"):
            value = data.get(key)
            if isinstance(value, list):
                return value
            if isinstance(value, dict):
                nested = get_results(value)
                if nested:
                    return nested
    return []


def _safe_decimal(value, default="0"):
    try:
        return Decimal(str(value)) if value is not None else Decimal(default)
    except Exception:
        return Decimal(default)


def _safe_int(value, default=0):
    try:
        return int(value) if value is not None else default
    except Exception:
        return default


def _unwrap_order(data):
    """Supplier detail endpoints sometimes wrap the payload under 'order'."""
    if isinstance(data, dict) and isinstance(data.get("order"), dict):
        return data["order"]
    return data


def _supplier_order_id(order_data):
    """Supplier's WholesaleOrder UUID is always exposed as `order_number`."""
    if not isinstance(order_data, dict):
        return None
    for key in ("order_number", "supplier_order_id", "uuid", "id"):
        val = order_data.get(key)
        if val:
            return str(val)
    return None


class SupplierConnectionView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            identity = supplier_client().identity()
        except SupplierAPIError as exc:
            return response_error(exc)

        connection, _ = SupplierConnection.objects.update_or_create(
            supplier_id=str(
                identity.get("supplier_id") or identity.get("id") or "primary"
            ),
            defaults={
                "supplier_name": (
                    identity.get("supplier_name")
                    or identity.get("company_name")
                    or "Supplier"
                ),
                "api_base_url": settings.SUPPLIER_API_BASE_URL,
                "is_active": True,
            },
        )

        return Response({
            "connection": SupplierConnectionSerializer(connection).data,
            "supplier": identity,
        })


class SupplierCategoryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            data = supplier_client().categories()
            return Response(get_results(data))
        except SupplierAPIError as exc:
            return response_error(exc)


class SupplierCatalogView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        params = {
            key: request.query_params.get(key)
            for key in ("search", "category", "page", "page_size")
            if request.query_params.get(key)
        }

        try:
            data = supplier_client().products(**params)
        except SupplierAPIError as exc:
            return response_error(exc)

        products = get_results(data)
        connection = SupplierConnection.objects.filter(is_active=True).first()

        if connection:
            for item in products:
                external_id = item.get("id") or item.get("pk")
                if external_id is None:
                    continue

                variant_id = str(
                    item.get("variant_id") or item.get("variant") or ""
                )
                stock = (
                    item.get("available_stock")
                    or item.get("stock")
                    or item.get("stock_quantity")
                    or item.get("quantity_available")
                    or item.get("total_stock")
                    or 0
                )
                price = (
                    item.get("wholesale_price")
                    or item.get("price")
                    or item.get("price_per_unit")
                    or 0
                )

                SupplierProduct.objects.update_or_create(
                    connection=connection,
                    supplier_product_id=str(external_id),
                    supplier_variant_id=variant_id,
                    defaults={
                        "supplier_sku": str(item.get("sku") or ""),
                        "product_name": str(item.get("name") or ""),
                        "variant_name": str(item.get("variant_name") or ""),
                        "description": str(item.get("description") or ""),
                        "image_url": str(
                            item.get("image") or item.get("image_url") or ""
                        ),
                        "wholesale_price": _safe_decimal(price),
                        "supplier_stock": _safe_int(stock),
                        "minimum_order_quantity": _safe_int(
                            item.get("minimum_order_quantity"), 1
                        ),
                        "is_active": (
                            item.get("status", "active") == "active"
                            and item.get("is_published", True)
                        ),
                        "last_synced_at": timezone.now(),
                    },
                )

        return Response(products)


class SupplierProductDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, product_id):
        try:
            data = supplier_client().product_detail(product_id)
            return Response(data)
        except SupplierAPIError as exc:
            return response_error(exc)


class SupplierCartView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            return Response(supplier_client().cart())
        except SupplierAPIError as exc:
            return response_error(exc)

    def post(self, request):
        product_id = request.data.get("product")
        quantity = request.data.get("quantity")
        color_id = request.data.get("color_id")

        try:
            quantity = int(quantity)
            if not product_id or quantity < 1:
                raise ValueError
        except (TypeError, ValueError):
            return Response(
                {"detail": "A valid product and quantity are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            color_id_value = int(color_id) if color_id is not None else None
        except (TypeError, ValueError):
            return Response(
                {"detail": "Color ID must be a valid integer."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            return Response(
                supplier_client().add_cart_item(
                    product_id,
                    quantity,
                    color_id=color_id_value,
                ),
                status=status.HTTP_200_OK,
            )
        except SupplierAPIError as exc:
            return response_error(exc)


class SupplierCartItemView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, item_id):
        try:
            quantity = int(request.data.get("quantity"))
            if quantity < 1:
                raise ValueError
        except (TypeError, ValueError):
            return Response(
                {"detail": "Quantity must be at least 1."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            return Response(
                supplier_client().update_cart_item(item_id, quantity)
            )
        except SupplierAPIError as exc:
            return response_error(exc)

    def delete(self, request, item_id):
        try:
            supplier_client().delete_cart_item(item_id)
            return Response(status=status.HTTP_204_NO_CONTENT)
        except SupplierAPIError as exc:
            return response_error(exc)


class SupplierCheckoutView(APIView):
    """
    Initialize order ON SUPPLIER, confirm it exists on the supplier,
    and return the supplier's canonical order payload. No local order row.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        try:
            supplier_response = supplier_client().create_order()
        except SupplierAPIError as exc:
            return response_error(exc)

        order_data = _unwrap_order(supplier_response)
        order_number = _supplier_order_id(order_data)

        if not order_number:
            return Response(
                {
                    "detail": "Supplier did not return order_number.",
                    "supplier_response": supplier_response,
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )

        # Confirm the supplier persisted the order
        try:
            detail = _unwrap_order(
                supplier_client().order_detail(order_number)
            )
        except SupplierAPIError as exc:
            return Response(
                {
                    "detail": (
                        "Supplier created the order but cannot retrieve it."
                    ),
                    "supplier_order_id": order_number,
                    "supplier_error": str(exc),
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response(
            detail if isinstance(detail, dict) else order_data,
            status=status.HTTP_201_CREATED,
        )


class SupplierOrderListView(APIView):
    """
    Direct proxy: fetch supplier's orders list and return the supplier's
    data as-is. No local order storage, no N+1 detail calls.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            data = supplier_client().orders(
                search=request.query_params.get("search", ""),
                status=request.query_params.get("status", ""),
            )
        except SupplierAPIError as exc:
            return response_error(exc)

        return Response(get_results(data) or [])


class SupplierOrderDetailView(APIView):
    """
    Direct proxy to supplier's order_detail. Returns supplier payload.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, order_id):
        try:
            remote = _unwrap_order(
                supplier_client().order_detail(str(order_id))
            )
            return Response(remote)
        except SupplierAPIError as exc:
            return response_error(exc)


class SupplierOrderPaymentInitializeView(APIView):
    """
    Direct proxy to supplier payment initialize.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, order_id):
        try:
            result = supplier_client().initialize_order_payment(str(order_id))
        except SupplierAPIError as exc:
            return response_error(exc)

        checkout_url = (
            result.get("checkout_url") if isinstance(result, dict) else None
        )
        if not checkout_url:
            return Response(
                {
                    "detail": "Supplier did not return a Chapa checkout URL.",
                    "supplier_response": result,
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response({"checkout_url": checkout_url})


class SupplierOrderPaymentVerifyView(APIView):
    """
    Direct proxy to supplier payment verify.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, order_id):
        try:
            result = supplier_client().verify_order_payment(str(order_id))
        except SupplierAPIError as exc:
            return response_error(exc)

        return Response({
            "payment": {
                "transaction_status": (result or {}).get("transaction_status"),
                "payment_status": (result or {}).get("payment_status"),
                "order_status": (result or {}).get("order_status"),
            },
        })


class SupplierOrderDeleteView(APIView):
    """
    Direct proxy to supplier cancel_order. Nothing stored locally.
    """
    permission_classes = [IsAuthenticated]

    def delete(self, request, order_id):
        try:
            supplier_client().cancel_order(str(order_id))
        except SupplierAPIError as exc:
            return response_error(exc)
        return Response(status=status.HTTP_204_NO_CONTENT)


class SupplierOrderCleanupView(APIView):
    """
    No local mirror → no cleanup needed. Kept so frontend route is valid.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        return Response({"deleted": 0, "remote_warnings": []})


class SupplierGoodsReceiptView(APIView):
    """
    Record physical receipt against supplier order items fetched live from
    supplier order_detail. Updates local inventory for the mapped product.
    """
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, order_id):
        try:
            remote = _unwrap_order(
                supplier_client().order_detail(str(order_id))
            )
        except SupplierAPIError as exc:
            return response_error(exc)

        if not isinstance(remote, dict):
            return Response(
                {"detail": "Supplier returned invalid order detail."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        if str(remote.get("status", "")).lower() not in (
            "shipped",
            "partially_delivered",
            "delivered",
        ):
            return Response(
                {
                    "detail": (
                        "Goods can only be received after the supplier has "
                        "shipped the order."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        receipt_items = request.data.get("items", [])
        if not receipt_items:
            return Response(
                {"detail": "At least one received item is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        connection = SupplierConnection.objects.filter(is_active=True).first()
        updated = 0

        for submitted in receipt_items:
            received = int(submitted.get("received_quantity", 0))
            damaged = int(submitted.get("damaged_quantity", 0))
            if received <= 0 or damaged < 0 or damaged > received:
                return Response(
                    {"detail": "Invalid received or damaged quantity."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            accepted = received - damaged

            supplier_product_id = submitted.get("supplier_product_id")
            if accepted > 0 and supplier_product_id and connection:
                sp = SupplierProduct.objects.filter(
                    connection=connection,
                    supplier_product_id=str(supplier_product_id),
                ).first()
                if sp:
                    if sp.local_product_image_id:
                        ProductImage.objects.filter(
                            pk=sp.local_product_image_id
                        ).update(stock=F("stock") + accepted)
                    elif sp.local_product_id:
                        Inventory.objects.filter(
                            product_id=sp.local_product_id
                        ).update(stock=F("stock") + accepted)
            updated += 1

        return Response(
            {"received_items": updated, "order_number": str(order_id)},
            status=status.HTTP_201_CREATED,
        )


class SupplierOrderPublishView(APIView):
    """
    Publish shipped supplier products to the local storefront.
    Uses supplier order_detail items to find matched SupplierProduct rows.
    """
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, order_id):
        try:
            remote = _unwrap_order(
                supplier_client().order_detail(str(order_id))
            )
        except SupplierAPIError as exc:
            return response_error(exc)

        if not isinstance(remote, dict):
            return Response(
                {"detail": "Supplier returned invalid order detail."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        if str(remote.get("status", "")).lower() not in (
            "shipped",
            "partially_delivered",
            "delivered",
        ):
            return Response(
                {
                    "detail": (
                        "Products can only be published after the supplier "
                        "has shipped the order."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        connection = SupplierConnection.objects.filter(is_active=True).first()
        if not connection:
            return Response(
                {"detail": "Supplier connection is not configured."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        published = []
        skipped = []

        for item in remote.get("items", []) or []:
            sp_id = item.get("supplier_product_id") or item.get("product_id")
            if not sp_id:
                skipped.append({"reason": "Missing supplier_product_id"})
                continue

            sp = SupplierProduct.objects.filter(
                connection=connection,
                supplier_product_id=str(sp_id),
            ).first()

            if not sp or not sp.local_product:
                skipped.append({
                    "supplier_product_id": sp_id,
                    "product_name": item.get("product_name"),
                    "reason": "No local product mapping exists.",
                })
                continue

            local_product = sp.local_product
            update_fields = []
            if hasattr(local_product, "status"):
                local_product.status = "active"
                update_fields.append("status")
            if hasattr(local_product, "is_published"):
                local_product.is_published = True
                update_fields.append("is_published")
            if update_fields:
                if hasattr(local_product, "updated_at"):
                    update_fields.append("updated_at")
                local_product.save(update_fields=update_fields)

            published.append({
                "supplier_product_id": sp_id,
                "product_name": item.get("product_name"),
                "local_product_id": local_product.id,
            })

        return Response({"published": published, "skipped": skipped})