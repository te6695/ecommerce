# store/supplier_views.py

import uuid

from decimal import Decimal

from django.conf import settings
from django.db import transaction
from django.db.models import F
from django.utils import timezone

from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated

from .models import (
    SupplierConnection,
    SupplierProduct,
    SupplierPurchaseOrder,
    SupplierPurchaseOrderItem,
    SupplierGoodsReceipt,
    SupplierGoodsReceiptItem,
    ProductImage,
    Inventory,
)

from .supplier_api import SupplierAPI, SupplierAPIError
from .supplier_serializers import (
    SupplierConnectionSerializer,
    SupplierProductSerializer,
    SupplierPurchaseOrderSerializer,
    SupplierGoodsReceiptSerializer,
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


class SupplierConnectionView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            identity = supplier_client().identity()
        except SupplierAPIError as exc:
            return response_error(exc)

        connection, _ = SupplierConnection.objects.update_or_create(
            supplier_id=str(
                identity.get("supplier_id")
                or identity.get("id")
                or "primary"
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

        connection = SupplierConnection.objects.filter(
            is_active=True
        ).first()

        if connection:
            for item in products:
                external_id = item.get("id") or item.get("pk")
                if external_id is None:
                    continue

                variant_id = str(
                    item.get("variant_id")
                    or item.get("variant")
                    or ""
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
                        "variant_name": str(
                            item.get("variant_name") or ""
                        ),
                        "description": str(
                            item.get("description") or ""
                        ),
                        "image_url": str(
                            item.get("image") or item.get("image_url") or ""
                        ),
                        "wholesale_price": Decimal(str(price)),
                        "supplier_stock": int(stock),
                        "minimum_order_quantity": int(
                            item.get("minimum_order_quantity") or 1
                        ),
                        "is_active": (
                            item.get("status", "active") == "active"
                            and item.get("is_published", True)
                        ),
                        "last_synced_at": timezone.now(),
                    },
                )

        # Always return a flat list so the frontend renders reliably.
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
    permission_classes = [IsAuthenticated]

    def post(self, request):
        try:
            supplier_response = supplier_client().create_order()
        except SupplierAPIError as exc:
            return response_error(exc)

        order_data = (
            supplier_response.get("order", supplier_response)
            if isinstance(supplier_response, dict)
            else {}
        )

        supplier_order_id = (
            order_data.get("order_number")
            or order_data.get("id")
        )

        if not supplier_order_id:
            return Response(
                {
                    "detail": (
                        "Supplier did not return an order ID. "
                        "The order response was not saved locally."
                    ),
                    "supplier_response": supplier_response,
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )

        connection = SupplierConnection.objects.filter(
            is_active=True
        ).first()

        if not connection:
            return Response(
                {"detail": "Supplier connection is not configured."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        order, created = SupplierPurchaseOrder.objects.get_or_create(
            connection=connection,
            supplier_order_id=str(supplier_order_id),
            defaults={
                "reference_number": str(
                    order_data.get("reference_number")
                    or supplier_order_id
                ),
                "status": order_data.get("status", "pending"),
                "total_amount": Decimal(
                    str(order_data.get("total") or 0)
                ),
                "currency": order_data.get("currency", "ETB"),
                "notes": request.data.get("notes", ""),
                "supplier_response": supplier_response,
                "created_by": request.user,
            },
        )

        if created:
            for item in order_data.get("items", []):
                external_product_id = (
                    item.get("product_id")
                    or item.get("product")
                    or item.get("id")
                )

                supplier_product = SupplierProduct.objects.filter(
                    connection=connection,
                    supplier_product_id=str(external_product_id),
                ).first()

                if not supplier_product:
                    continue

                SupplierPurchaseOrderItem.objects.create(
                    order=order,
                    supplier_product=supplier_product,
                    product_name=item.get(
                        "product_name",
                        supplier_product.product_name,
                    ),
                    sku=item.get("sku", supplier_product.supplier_sku),
                    supplier_variant_id=str(
                        item.get("variant_id") or ""
                    ),
                    unit_price=Decimal(
                        str(
                            item.get(
                                "unit_price",
                                supplier_product.wholesale_price,
                            )
                        )
                    ),
                    quantity=int(item.get("quantity") or 1),
                    delivered_quantity=0,
                )

        return Response(
            SupplierPurchaseOrderSerializer(order).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class SupplierOrderListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            data = supplier_client().orders(
                search=request.query_params.get("search", ""),
                status=request.query_params.get("status", ""),
            )
        except SupplierAPIError as exc:
            return response_error(exc)

        supplier_orders = get_results(data)
        connection = SupplierConnection.objects.filter(
            is_active=True
        ).first()

        if connection:
            for remote in supplier_orders:
                remote_id = remote.get("order_number") or remote.get("id")
                if not remote_id:
                    continue

                SupplierPurchaseOrder.objects.update_or_create(
                    connection=connection,
                    supplier_order_id=str(remote_id),
                    defaults={
                        "reference_number": str(
                            remote.get("reference_number") or remote_id
                        ),
                        "status": remote.get("status", "pending"),
                        "total_amount": Decimal(
                            str(remote.get("total") or 0)
                        ),
                        "currency": remote.get("currency", "ETB"),
                        "supplier_response": remote,
                    },
                )

        return Response(data)


class SupplierOrderDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, order_id):
        try:
            remote = supplier_client().order_detail(order_id)
        except SupplierAPIError as exc:
            return response_error(exc)

        connection = SupplierConnection.objects.filter(
            is_active=True
        ).first()

        order = SupplierPurchaseOrder.objects.filter(
            connection=connection,
            supplier_order_id=str(order_id),
        ).first()

        if order:
            order.status = remote.get("status", order.status)
            order.supplier_response = remote
            order.save(update_fields=[
                "status",
                "supplier_response",
                "updated_at",
            ])

            return Response(
                SupplierPurchaseOrderSerializer(order).data
            )

        return Response(remote)


class SupplierGoodsReceiptView(APIView):
    """
    Buyer staff record what physically arrived.

    received_quantity includes damaged goods.
    accepted_quantity = received_quantity - damaged_quantity.
    Only accepted_quantity increases local inventory.
    """

    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, order_id):
        order = (
            SupplierPurchaseOrder.objects
            .select_for_update()
            .filter(pk=order_id)
            .first()
        )

        if not order:
            return Response(
                {"detail": "Purchase order not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        if order.status not in (
            "shipped",
            "partially_delivered",
            "delivered",
        ):
            return Response(
                {
                    "detail": (
                        "Goods can only be received after the supplier "
                        "has shipped the order."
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

        receipt = SupplierGoodsReceipt.objects.create(
            order=order,
            receipt_number=f"GR-{uuid.uuid4().hex[:12].upper()}",
            received_by=request.user,
            notes=request.data.get("notes", ""),
        )

        for submitted in receipt_items:
            order_item = (
                SupplierPurchaseOrderItem.objects
                .select_for_update()
                .filter(
                    pk=submitted.get("purchase_order_item"),
                    order=order,
                )
                .first()
            )

            if not order_item:
                raise ValueError("Invalid purchase order item.")

            received = int(submitted.get("received_quantity", 0))
            damaged = int(submitted.get("damaged_quantity", 0))

            if received <= 0 or damaged < 0 or damaged > received:
                raise ValueError("Invalid received or damaged quantity.")

            if order_item.delivered_quantity + received > order_item.quantity:
                raise ValueError(
                    f"Received quantity exceeds ordered quantity for "
                    f"{order_item.product_name}."
                )

            accepted = received - damaged

            SupplierGoodsReceiptItem.objects.create(
                receipt=receipt,
                purchase_order_item=order_item,
                received_quantity=received,
                damaged_quantity=damaged,
                accepted_quantity=accepted,
            )

            order_item.delivered_quantity += received
            order_item.save(update_fields=["delivered_quantity"])

            if accepted > 0:
                supplier_product = order_item.supplier_product

                if supplier_product.local_product_image_id:
                    ProductImage.objects.filter(
                        pk=supplier_product.local_product_image_id
                    ).update(stock=F("stock") + accepted)

                elif supplier_product.local_product_id:
                    Inventory.objects.filter(
                        product_id=supplier_product.local_product_id
                    ).update(stock=F("stock") + accepted)

        receipt.inventory_updated = True
        receipt.inventory_updated_at = timezone.now()
        receipt.save(update_fields=[
            "inventory_updated",
            "inventory_updated_at",
        ])

        all_items = list(order.items.select_for_update())

        all_received = all(
            item.delivered_quantity >= item.quantity
            for item in all_items
        )

        any_received = any(
            item.delivered_quantity > 0
            for item in all_items
        )

        if all_received:
            order.status = "delivered"
        elif any_received:
            order.status = "partially_delivered"

        order.save(update_fields=["status", "updated_at"])

        return Response(
            SupplierGoodsReceiptSerializer(receipt).data,
            status=status.HTTP_201_CREATED,
        )