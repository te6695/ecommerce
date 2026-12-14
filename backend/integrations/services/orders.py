import logging
from decimal import Decimal

from django.db import transaction

from store.models import Inventory, Product, ProductImage

from .client import SupplierAPIError, SupplierClient
from ..models import SupplierOrderLink

logger = logging.getLogger(__name__)


class OrderPushError(Exception):
    pass


def _resolve_connection(order):
    """All items in an order must come from the same supplier."""
    connections = {
        item.product.source_connection_id
        for item in order.items.select_related("product")
        if item.product and item.product.source_connection_id
    }
    if len(connections) != 1:
        raise OrderPushError(
            f"Order {order.id} spans {len(connections)} supplier connections; "
            "cannot push atomically."
        )
    from ..models import SupplierConnection
    return SupplierConnection.objects.get(pk=connections.pop())


def _build_payload(order, connection):
    items = []
    for item in order.items.select_related("product", "image"):
        product: Product = item.product
        if not product or not product.source_product_id:
            raise OrderPushError(f"Order item {item.id} is not linked to a supplier product.")

        if item.quantity < product.moq:
            raise OrderPushError(
                f"{product.name}: quantity {item.quantity} is below MOQ {product.moq}."
            )

        # Translate buyer color name back to supplier's image/color id
        source_image_id = None
        if item.image and item.image.source_image_id:
            source_image_id = item.image.source_image_id

        items.append(
            {
                "product_id": product.source_product_id,
                "sku": product.source_sku,
                "quantity": item.quantity,
                "image_id": source_image_id,
                "color": item.color or "",
                "unit_price": str(item.unit_price),  # informational; supplier prices authoritative
            }
        )

    return {
        "buyer_reference": str(order.id),                     # idempotency key
        "currency": connection.currency,
        "items": items,
        "shipping": {
            "full_name": order.full_name,
            "phone": order.phone,
            "address": order.shipping_address,
            "note": order.note,
            "delivery_zone": order.delivery_zone.name if order.delivery_zone_id else "",
            "latitude": order.delivery_latitude,
            "longitude": order.delivery_longitude,
        },
        "callback_url": None,  # set below from settings if needed
    }


@transaction.atomic
def push_order_to_supplier(order):
    """Call after buyer's payment is confirmed. Idempotent on order.id."""
    # Idempotent: return existing link if already pushed
    existing = SupplierOrderLink.objects.filter(order=order).first()
    if existing and existing.supplier_order_number:
        return existing

    connection = _resolve_connection(order)
    client = SupplierClient(connection)
    payload = _build_payload(order, connection)

    try:
        response = client.create_order(payload)
    except SupplierAPIError as exc:
        logger.exception("Supplier order push failed for %s", order.id)
        raise OrderPushError(str(exc)) from exc

    link, _ = SupplierOrderLink.objects.update_or_create(
        order=order,
        defaults={
            "connection": connection,
            "supplier_order_number": response.get("order_number", ""),
            "supplier_status": response.get("status", ""),
            "supplier_tracking_carrier": response.get("tracking_carrier", ""),
            "supplier_tracking_number": response.get("tracking_number", ""),
            "raw_response": response,
        },
    )

    # Mirror tracking onto the buyer's order so the customer sees it
    order.tracking_carrier = link.supplier_tracking_carrier  # adjust to your field
    order.tracking_number = link.supplier_tracking_number
    order.save(update_fields=["tracking_carrier", "tracking_number"])

    return link


@transaction.atomic
def apply_supplier_status_update(connection, payload):
    """Called from the webhook handler."""
    supplier_order_number = payload.get("order_number")
    status = payload.get("status", "")
    link = SupplierOrderLink.objects.select_related("order").filter(
        connection=connection,
        supplier_order_number=supplier_order_number,
    ).first()
    if not link:
        logger.warning("Unknown supplier order %s", supplier_order_number)
        return None

    link.supplier_status = status
    link.supplier_tracking_carrier = payload.get("tracking_carrier", link.supplier_tracking_carrier)
    link.supplier_tracking_number = payload.get("tracking_number", link.supplier_tracking_number)
    link.save()

    order = link.order
    order.tracking_carrier = link.supplier_tracking_carrier
    order.tracking_number = link.supplier_tracking_number

    status_map = {
        "confirmed": "processing",
        "processing": "processing",
        "shipped": "shipped",
        "delivered": "delivered",
        "cancelled": "canceled",
    }
    if status in status_map:
        order.status = status_map[status]
    order.save()
    return order