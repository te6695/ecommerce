# store/supplier_views.py

import re
import traceback
import urllib.request
import uuid
from decimal import Decimal, ROUND_HALF_UP
from django.utils.text import slugify
from django.conf import settings
from django.core.files.base import ContentFile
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
    SupplierPurchaseOrder,
    SupplierPurchaseOrderItem,
    SupplierGoodsReceipt,
    SupplierGoodsReceiptItem,
    Category,
    Product,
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
def _extract_supplier_category(item, category_map=None):
    """
    Return (name, slug, id) from a supplier product payload.

    Supplier payload shape (verified):
        {
          "category": 17,
          "category_name": "Clothing & Uniforms",
          "category_id": 17
        }
    No slug is sent, so we derive one with slugify(name).
    """
    if not isinstance(item, dict):
        return "", "", ""

    cat = item.get("category")
    cat_id = item.get("category_id")
    cat_name = item.get("category_name") or item.get("category_title") or ""
    cat_slug = item.get("category_slug") or ""

    # Nested dict case (some suppliers)
    if isinstance(cat, dict):
        cat_name = cat.get("name") or cat.get("title") or cat_name
        cat_slug = cat.get("slug") or cat_slug
        cat_id = cat.get("id") or cat.get("pk") or cat_id

    # Only ID / string in `category`
    if cat_id is None and isinstance(cat, (int, str)):
        cat_id = cat
    if not cat_name and isinstance(cat, str) and not cat_id:
        cat_name = cat

    cat_id = str(cat_id) if cat_id not in (None, "") else ""
    cat_name = str(cat_name or "").strip()
    cat_slug = str(cat_slug or "").strip()

    # Resolve name/slug from the categories endpoint if only an id is present
    if (not cat_name or not cat_slug) and cat_id and category_map:
        entry = category_map.get(cat_id) or {}
        cat_name = cat_name or entry.get("name", "")
        cat_slug = cat_slug or entry.get("slug", "")

    # Derive slug from name when supplier didn't send one
    if cat_name and not cat_slug:
        cat_slug = slugify(cat_name)

    return cat_name, cat_slug, cat_id
def _apply_storefront_price(local_product, wholesale_price, markup_percent=None, explicit_price=None):
    """
    Set the local Product.price for the storefront.
    - If explicit_price is provided, use it.
    - Else apply markup_percent to wholesale_price.
    """
    wholesale = _safe_decimal(wholesale_price, "0")

    if explicit_price is not None:
        storefront_price = _safe_decimal(explicit_price, "0")
    else:
        pct = _safe_decimal(markup_percent if markup_percent is not None else 20, "20")
        storefront_price = (
            wholesale * (Decimal("100") + pct) / Decimal("100")
        ).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    local_product.price = storefront_price
    local_product.save(update_fields=["price", "updated_at"])
    return storefront_price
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
    if isinstance(data, dict) and isinstance(data.get("order"), dict):
        return data["order"]
    return data


def _extract_supplier_uuid(order_data):
    if not isinstance(order_data, dict):
        return None
    for key in ("order_number", "supplier_order_id", "uuid", "id"):
        value = order_data.get(key)
        if value:
            return str(value)
    return None


def _extract_supplier_items(order_data):
    if not isinstance(order_data, dict):
        return []
    items = order_data.get("items")
    return items if isinstance(items, list) else []


def _item_supplier_product_id(item):
    if not isinstance(item, dict):
        return None
    val = (
        item.get("supplier_product_id")
        or item.get("product_id")
        or item.get("product")
        or item.get("id")
    )
    return str(val) if val is not None else None

def _resolve_category(sp):
    """
    Pick (or create) the local Category that matches the SupplierProduct's
    supplier_category_name / supplier_category_slug.

    Falls back to 'supplier-import' only if the supplier has no category info.
    """
    name = (sp.supplier_category_name or "").strip()
    slug = (sp.supplier_category_slug or "").strip()

    if name or slug:
        # 1. Try matching by slug first (stable), then by name.
        category = None
        if slug:
            category = Category.objects.filter(slug=slug).first()
        if not category and name:
            category = Category.objects.filter(name__iexact=name).first()
        if not category:
            # 2. Create it.
            base_slug = slug or slugify(name) or "supplier-category"
            candidate = base_slug
            i = 1
            while Category.objects.filter(slug=candidate).exists():
                candidate = f"{base_slug}-{i}"
                i += 1
            category = Category.objects.create(
                name=name or candidate.replace("-", " ").title(),
                slug=candidate,
                is_active=True,
            )
        return category

    # Fallback only when supplier didn't provide any category
    category, _ = Category.objects.get_or_create(
        slug="supplier-import",
        defaults={"name": "Supplier Import", "is_active": True},
    )
    return category

def _ensure_local_product(connection, sp, initial_stock=None):
    """
    Ensure a buyer-side Product + ProductImage + Inventory exists and is
    active for the given SupplierProduct. Uses the supplier's actual
    category if known; otherwise falls back to 'Supplier Import'.
    """
    created = False

    category = _resolve_category(sp)

    local_product = sp.local_product
    if not local_product:
        slug_base = (
            f"sup-{sp.supplier_sku or sp.supplier_product_id}"
            .lower()
            .replace(" ", "-")
        )[:200]
        slug = slug_base
        idx = 1
        while Product.objects.filter(slug=slug).exists():
            slug = f"{slug_base}-{idx}"
            idx += 1

        local_product = Product.objects.create(
            name=sp.product_name or "Supplier Product",
            slug=slug,
            description=sp.description or "",
            category=category,
            price=sp.wholesale_price or Decimal("0.00"),
            is_active=True,
            source="supplier",
        )
        sp.local_product = local_product
        created = True
    else:
        # Tag existing products as supplier-sourced (covers products that
        # were created before the `source` field existed, or that were
        # originally added manually and later linked to a supplier product).
        if local_product.source != "supplier":
            local_product.source = "supplier"
            local_product.save(update_fields=["source", "updated_at"])

        # If the product already exists but is still in the generic
        # "Supplier Import" category (from an older publish), fix it.
        if (
            local_product.category
            and local_product.category.slug == "supplier-import"
            and (sp.supplier_category_name or sp.supplier_category_slug)
        ):
            local_product.category = category
            local_product.save(update_fields=["category", "updated_at"])

    # ── stock + images + Inventory ───────────────────────────────────────
    stock_for_new = (
        int(initial_stock)
        if initial_stock is not None
        else (sp.supplier_stock or 0)
    )

    if not local_product.images.exists():
        if sp.image_url:
            try:
                req = urllib.request.Request(
                    sp.image_url, headers={"User-Agent": "Mozilla/5.0"}
                )
                with urllib.request.urlopen(req, timeout=10) as resp:
                    content = resp.read()
                filename = (
                    sp.image_url.split("/")[-1].split("?")[0] or "supplier.jpg"
                )
                pi = ProductImage.objects.create(
                    product=local_product,
                    color=sp.variant_name or "",
                    sku=sp.supplier_sku or "",
                    stock=stock_for_new,
                    is_primary=True,
                )
                pi.image.save(filename, ContentFile(content), save=True)
            except Exception:
                if not local_product.images.exists():
                    ProductImage.objects.create(
                        product=local_product,
                        color=sp.variant_name or "",
                        sku=sp.supplier_sku or "",
                        stock=stock_for_new,
                        is_primary=True,
                    )
        else:
            ProductImage.objects.create(
                product=local_product,
                color=sp.variant_name or "",
                sku=sp.supplier_sku or "",
                stock=stock_for_new,
                is_primary=True,
            )
        created = True

    inv, inv_created = Inventory.objects.get_or_create(
        product=local_product,
        defaults={"stock": stock_for_new},
    )

    if initial_stock is not None:
        inv.stock = int(initial_stock)
        inv.save(update_fields=["stock", "updated_at"])
        primary = local_product.images.filter(is_primary=True).first()
        if primary:
            primary.stock = int(initial_stock)
            primary.save(update_fields=["stock"])

    if not local_product.is_active:
        local_product.is_active = True
        local_product.save(update_fields=["is_active"])

    sp.save(update_fields=["local_product"])

    return local_product, created

# ── Connection ────────────────────────────────────────────────────────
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

        # Build id -> {name, slug} lookup (belt & braces; payload also has category_name)
        category_map = {}
        try:
            for c in get_results(supplier_client().categories()) or []:
                if isinstance(c, dict):
                    cid = c.get("id") or c.get("pk")
                    if cid is not None:
                        category_map[str(cid)] = {
                            "name": c.get("name") or c.get("title") or "",
                            "slug": slugify(c.get("name") or c.get("title") or ""),
                        }
        except SupplierAPIError:
            category_map = {}

        products = get_results(data)
        connection = SupplierConnection.objects.filter(is_active=True).first()

        if connection:
            for item in products:
                external_id = item.get("id") or item.get("pk")
                if external_id is None:
                    continue

                variant_id = str(item.get("variant_id") or item.get("variant") or "")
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

                cat_name, cat_slug, cat_id = _extract_supplier_category(
                    item, category_map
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
                        "image_url": str(item.get("image") or item.get("image_url") or ""),
                        "wholesale_price": _safe_decimal(price),
                        "supplier_stock": _safe_int(stock),
                        "minimum_order_quantity": _safe_int(
                            item.get("minimum_order_quantity"), 1
                        ),
                        "supplier_category_name": cat_name,
                        "supplier_category_slug": cat_slug,
                        "supplier_category_id": cat_id,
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
        except SupplierAPIError as exc:
            return response_error(exc)

        connection = SupplierConnection.objects.filter(is_active=True).first()
        if connection and isinstance(data, dict):
            ext_id = data.get("id") or data.get("pk")
            if ext_id is not None:
                cat_name, cat_slug, cat_id = _extract_supplier_category(data)
                SupplierProduct.objects.filter(
                    connection=connection,
                    supplier_product_id=str(ext_id),
                ).update(
                    supplier_category_name=cat_name,
                    supplier_category_slug=cat_slug,
                    supplier_category_id=cat_id,
                )

        return Response(data)
# ── Cart ──────────────────────────────────────────────────────────────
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


# ── Checkout ──────────────────────────────────────────────────────────
class SupplierCheckoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        try:
            supplier_response = supplier_client().create_order()
        except SupplierAPIError as exc:
            return response_error(exc)

        order_data = _unwrap_order(supplier_response)
        supplier_order_id = _extract_supplier_uuid(order_data)

        if not supplier_order_id:
            return Response(
                {
                    "detail": "Supplier did not return order_number.",
                    "supplier_response": supplier_response,
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )

        try:
            detail = _unwrap_order(
                supplier_client().order_detail(supplier_order_id)
            )
        except SupplierAPIError as exc:
            return Response(
                {
                    "detail": "Supplier created order but cannot retrieve it.",
                    "supplier_order_id": supplier_order_id,
                    "supplier_error": str(exc),
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )

        order_data = detail if isinstance(detail, dict) else order_data

        connection = SupplierConnection.objects.filter(is_active=True).first()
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
                    order_data.get("reference_number") or supplier_order_id
                ),
                "status": str(order_data.get("status") or "pending"),
                "total_amount": _safe_decimal(
                    order_data.get("total") or order_data.get("total_amount")
                ),
                "currency": str(order_data.get("currency") or "ETB"),
                "notes": request.data.get("notes", ""),
                "supplier_response": supplier_response,
                "created_by": request.user,
            },
        )

        items = _extract_supplier_items(order_data)
        if items and not order.items.exists():
            for item in items:
                ext_id = _item_supplier_product_id(item)
                sp = (
                    SupplierProduct.objects.filter(
                        connection=connection,
                        supplier_product_id=ext_id,
                    ).first()
                    if ext_id
                    else None
                )
                SupplierPurchaseOrderItem.objects.create(
                    order=order,
                    supplier_product=sp,
                    product_name=str(
                        item.get("product_name")
                        or (sp.product_name if sp else "Product")
                    ),
                    sku=str(
                        item.get("sku") or (sp.supplier_sku if sp else "")
                    ),
                    supplier_variant_id=str(item.get("variant_id") or ""),
                    unit_price=_safe_decimal(
                        item.get("unit_price")
                        or (sp.wholesale_price if sp else 0)
                    ),
                    quantity=_safe_int(item.get("quantity"), 1),
                    delivered_quantity=0,
                )

        return Response(
            SupplierPurchaseOrderSerializer(order).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


# ── Order list ────────────────────────────────────────────────────────
class SupplierOrderListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        connection = SupplierConnection.objects.filter(is_active=True).first()

        try:
            data = supplier_client().orders(
                search=request.query_params.get("search", ""),
                status=request.query_params.get("status", ""),
            )
        except SupplierAPIError as exc:
            return response_error(exc)

        supplier_orders = get_results(data) or []
        valid_ids = []

        for remote in supplier_orders:
            if not isinstance(remote, dict):
                continue
            remote_id = _extract_supplier_uuid(remote)
            if not remote_id:
                continue
            valid_ids.append(str(remote_id))

            if connection:
                try:
                    order, _ = SupplierPurchaseOrder.objects.update_or_create(
                        connection=connection,
                        supplier_order_id=str(remote_id),
                        defaults={
                            "reference_number": str(
                                remote.get("reference_number") or remote_id
                            ),
                            "status": str(remote.get("status") or "pending"),
                            "total_amount": _safe_decimal(
                                remote.get("total")
                                or remote.get("total_amount")
                                or 0
                            ),
                            "currency": str(remote.get("currency") or "ETB"),
                            "supplier_response": remote,
                        },
                    )

                    items = _extract_supplier_items(remote)
                    for item in items:
                        ext_id = _item_supplier_product_id(item)
                        sp = (
                            SupplierProduct.objects.filter(
                                connection=connection,
                                supplier_product_id=ext_id,
                            ).first()
                            if ext_id
                            else None
                        )
                        variant_id = str(item.get("variant_id") or "")

                        # Match existing line by (order, supplier product, variant)
                        existing = None
                        if sp:
                            existing = SupplierPurchaseOrderItem.objects.filter(
                                order=order,
                                supplier_product=sp,
                                supplier_variant_id=variant_id,
                            ).first()
                        else:
                            existing = SupplierPurchaseOrderItem.objects.filter(
                                order=order,
                                supplier_product__isnull=True,
                                supplier_variant_id=variant_id,
                            ).first()

                        if existing:
                            existing.product_name = str(
                                item.get("product_name")
                                or existing.product_name
                            )
                            existing.sku = str(
                                item.get("sku") or existing.sku
                            )
                            existing.unit_price = _safe_decimal(
                                item.get("unit_price")
                                or existing.unit_price
                            )
                            existing.quantity = _safe_int(
                                item.get("quantity"), existing.quantity
                            )
                            existing.delivered_quantity = _safe_int(
                                item.get("delivered_quantity"),
                                existing.delivered_quantity,
                            )
                            existing.save()
                        else:
                            SupplierPurchaseOrderItem.objects.create(
                                order=order,
                                supplier_product=sp,
                                product_name=str(
                                    item.get("product_name")
                                    or (sp.product_name if sp else "Product")
                                ),
                                sku=str(
                                    item.get("sku")
                                    or (sp.supplier_sku if sp else "")
                                ),
                                supplier_variant_id=variant_id,
                                unit_price=_safe_decimal(
                                    item.get("unit_price")
                                    or (sp.wholesale_price if sp else 0)
                                ),
                                quantity=_safe_int(item.get("quantity"), 1),
                                delivered_quantity=_safe_int(
                                    item.get("delivered_quantity"), 0
                                ),
                            )
                except Exception as exc:
                    print(f"[SupplierOrderListView] sync failed: {exc}")
                    traceback.print_exc()

        if connection and valid_ids:
            SupplierPurchaseOrder.objects.filter(
                connection=connection
            ).exclude(supplier_order_id__in=valid_ids).delete()

        return Response(supplier_orders)

class SupplierOrderDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, order_id):
        order = SupplierPurchaseOrder.objects.filter(
            supplier_order_id=str(order_id)
        ).first()
        if not order:
            return Response(
                {"detail": f"Purchase order '{order_id}' not found."},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response(SupplierPurchaseOrderSerializer(order).data)

# ── Goods receipt (manual alternative to QR) ──────────────────────────
class SupplierGoodsReceiptView(APIView):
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
                {"detail": "Goods can only be received after supplier shipped."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        receipt_items = request.data.get("items", [])
        if not receipt_items:
            return Response(
                {"detail": "At least one received item is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        connection = SupplierConnection.objects.filter(is_active=True).first()
        if not connection:
            return Response(
                {"detail": "Supplier connection is not configured."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        updated = 0
        for submitted in receipt_items:
            sp_id = str(
                submitted.get("supplier_product_id")
                or submitted.get("purchase_order_item")
                or ""
            )
            received = int(submitted.get("received_quantity", 0))
            damaged = int(submitted.get("damaged_quantity", 0))

            if received <= 0 or damaged < 0 or damaged > received:
                return Response(
                    {"detail": "Invalid received or damaged quantity."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            accepted = received - damaged

            if accepted > 0:
                sp = SupplierProduct.objects.filter(
                    connection=connection,
                    supplier_product_id=sp_id,
                ).first()
                if sp:
                    if sp.local_variant_id:
                        ProductImage.objects.filter(
                            pk=sp.local_variant_id
                        ).update(stock=F("stock") + accepted)
                    elif sp.local_product_id:
                        inv = Inventory.objects.filter(
                            product_id=sp.local_product_id
                        ).first()
                        if inv:
                            inv.stock = F("stock") + accepted
                            inv.save(update_fields=["stock", "updated_at"])
                        else:
                            Inventory.objects.create(
                                product_id=sp.local_product_id,
                                stock=accepted,
                            )
            updated += 1

        return Response(
            {
                "received_items": updated,
                "order_number": str(order_id),
                "status": "delivered",
            },
            status=status.HTTP_201_CREATED,
        )


# ── Payment ───────────────────────────────────────────────────────────
class SupplierOrderPaymentInitializeView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, order_id):
        order = SupplierPurchaseOrder.objects.filter(
            supplier_order_id=str(order_id)
        ).first()
        supplier_ref = (
            order.supplier_order_id
            if order and order.supplier_order_id
            else str(order_id)
        )
        if not supplier_ref:
            return Response(
                {"detail": "Order has no supplier reference."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            result = supplier_client().initialize_order_payment(supplier_ref)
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

        if order:
            order.supplier_response = {
                **(order.supplier_response or {}),
                "payment_checkout_url": checkout_url,
            }
            order.save(update_fields=["supplier_response", "updated_at"])

        return Response({
            "order": SupplierPurchaseOrderSerializer(order).data if order else None,
            "checkout_url": checkout_url,
        })


class SupplierOrderPaymentVerifyView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, order_id):
        order = SupplierPurchaseOrder.objects.filter(
            supplier_order_id=str(order_id)
        ).first()
        supplier_ref = (
            order.supplier_order_id
            if order and order.supplier_order_id
            else str(order_id)
        )
        if not supplier_ref:
            return Response(
                {"detail": "Order has no supplier reference."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            result = supplier_client().verify_order_payment(supplier_ref)
        except SupplierAPIError as exc:
            return response_error(exc)

        transaction_status = (result or {}).get("transaction_status")
        payment_status = (result or {}).get("payment_status")
        order_status = (result or {}).get("order_status")

        if order:
            update_fields = ["updated_at"]
            if order_status:
                order.status = order_status
                update_fields.append("status")
            order.supplier_response = {
                **(order.supplier_response or {}),
                "payment_status": payment_status,
                "transaction_status": transaction_status,
                "order_status": order_status,
            }
            update_fields.append("supplier_response")
            order.save(update_fields=update_fields)

        return Response({
            "order": SupplierPurchaseOrderSerializer(order).data if order else None,
            "payment": {
                "transaction_status": transaction_status,
                "payment_status": payment_status,
                "order_status": order_status,
            },
        })


# ── Delivery QR proxy (per-unit token endpoints) ──────────────────────
class SupplierDeliveryQRPreviewView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        token = str(request.data.get("token") or "").strip()
        if not token:
            return Response(
                {"detail": "QR token is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            data = supplier_client().delivery_qr_preview(token)
            return Response(data)
        except SupplierAPIError as exc:
            return response_error(exc)


class SupplierDeliveryQRConfirmView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        token = str(request.data.get("token") or "").strip()
        if not token:
            return Response(
                {"detail": "QR token is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            data = supplier_client().delivery_qr_confirm(token)
            return Response(data)
        except SupplierAPIError as exc:
            return response_error(exc)


def _remote_items_by_product(remote):
    """Map supplier_product_id -> remote item dict, for delivery/status lookup."""
    mapping = {}
    for item in _extract_supplier_items(remote):
        sp_id = _item_supplier_product_id(item)
        if sp_id:
            mapping[str(sp_id)] = item
    return mapping


def _is_remote_line_delivered(remote_item):
    """A line is publishable only if it was shipped and fully delivered."""
    shipped = _safe_int(
        remote_item.get("shipped_quantity") or remote_item.get("quantity"), 0
    )
    delivered = _safe_int(remote_item.get("delivered_quantity"), 0)
    return shipped > 0 and delivered >= shipped


class SupplierOrderPublishView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, order_id):
        order = SupplierPurchaseOrder.objects.filter(
            supplier_order_id=str(order_id)
        ).first()
        if not order:
            return Response(
                {"detail": "Order not found locally."},
                status=status.HTTP_404_NOT_FOUND,
            )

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

        if str(remote.get("status", "")).lower() != "delivered":
            return Response(
                {
                    "detail": (
                        "Products can only be published after every shipped "
                        "unit has been confirmed via QR and the supplier "
                        "has marked the order delivered."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        # ── Global markup percent from request (optional, default 20%) ──
        try:
            global_markup = request.data.get("markup_percent")
            if global_markup is not None:
                global_markup = Decimal(str(global_markup))
                if global_markup < 0:
                    raise ValueError
        except Exception:
            return Response(
                {"detail": "markup_percent must be a non-negative number."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # ── Parse buyer selection ──────────────────────────────────────
        # Body: {"markup_percent": 20, "items": [{"id": 12, "quantity": 8, "markup_percent": 25}, ...]}
        # or legacy: {"items": [12, 13]}
        raw = request.data.get("items")
        selection = None
        if raw is not None:
            if not isinstance(raw, list):
                return Response(
                    {"detail": "'items' must be a list."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            selection = {}
            for entry in raw:
                if isinstance(entry, dict):
                    item_id = entry.get("id")
                    qty = entry.get("quantity")
                    item_markup = entry.get("markup_percent")
                    explicit_price = entry.get("price")
                else:
                    item_id = entry
                    qty = None
                    item_markup = None
                    explicit_price = None

                if item_id is None:
                    return Response(
                        {"detail": "Each selection entry needs an 'id'."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                try:
                    item_id = int(item_id)
                    qty = int(qty) if qty is not None else None
                    item_markup = (
                        Decimal(str(item_markup))
                        if item_markup is not None
                        else None
                    )
                    explicit_price = (
                        Decimal(str(explicit_price))
                        if explicit_price is not None
                        else None
                    )
                    if item_markup is not None and item_markup < 0:
                        raise ValueError
                    if explicit_price is not None and explicit_price < 0:
                        raise ValueError
                except Exception:
                    return Response(
                        {"detail": "Invalid item id, quantity, markup_percent, or price."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                selection[item_id] = {
                    "quantity": qty,
                    "markup_percent": item_markup,
                    "price": explicit_price,
                }

        connection = order.connection
        published = []
        skipped = []

        for order_item in order.items.select_for_update().all():
            # 1. Buyer selection gate
            if selection is not None:
                if order_item.id not in selection:
                    skipped.append({
                        "order_item_id": order_item.id,
                        "product_name": order_item.product_name,
                        "reason": "Not selected by buyer.",
                    })
                    continue
                sel = selection[order_item.id]
                requested_qty = sel["quantity"]
                item_markup = sel["markup_percent"]
                explicit_price = sel["price"]
            else:
                requested_qty = None
                item_markup = None
                explicit_price = None

            sp = order_item.supplier_product
            if not sp:
                skipped.append({
                    "order_item_id": order_item.id,
                    "product_name": order_item.product_name,
                    "reason": "No linked supplier product record.",
                })
                continue

            # 2. Must be paid & fully delivered on the supplier
            ordered = int(order_item.quantity or 0)
            delivered = int(order_item.delivered_quantity or 0)

            if ordered <= 0:
                skipped.append({
                    "order_item_id": order_item.id,
                    "product_name": order_item.product_name,
                    "reason": "Zero ordered quantity.",
                })
                continue
            if delivered < ordered:
                skipped.append({
                    "order_item_id": order_item.id,
                    "product_name": order_item.product_name,
                    "reason": f"Only {delivered}/{ordered} units confirmed delivered.",
                })
                continue

            # 3. Already-published gate — prevent double publishing
            already_published = int(order_item.published_quantity or 0)
            remaining_publishable = max(0, delivered - already_published)
            if remaining_publishable <= 0:
                skipped.append({
                    "order_item_id": order_item.id,
                    "product_name": order_item.product_name,
                    "reason": (
                        f"Already published {already_published}/{delivered} units."
                    ),
                })
                continue

            # 4. Decide how many units to publish
            if requested_qty is None:
                publish_qty = remaining_publishable
            else:
                if requested_qty <= 0:
                    skipped.append({
                        "order_item_id": order_item.id,
                        "product_name": order_item.product_name,
                        "reason": "Buyer set quantity to 0.",
                    })
                    continue
                if requested_qty > remaining_publishable:
                    return Response(
                        {
                            "detail": (
                                f"Cannot publish {requested_qty} units for "
                                f"{order_item.product_name}; only "
                                f"{remaining_publishable} remain "
                                f"unpublished."
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                publish_qty = requested_qty

            # 5. Publish — stock = THIS line's published units, not supplier stock
            sp.wholesale_price = _safe_decimal(
                order_item.unit_price or sp.wholesale_price
            )
            if not sp.product_name:
                sp.product_name = order_item.product_name or "Supplier Product"
            sp.save()

            new_total_published = already_published + publish_qty
            local_product, _ = _ensure_local_product(
                connection,
                sp,
                initial_stock=new_total_published,
            )
            local_product.is_active = True

            # 6. Apply storefront selling price (markup or explicit)
            effective_markup = (
                item_markup
                if item_markup is not None
                else (global_markup if global_markup is not None else Decimal("20"))
            )
            storefront_price = _apply_storefront_price(
                local_product,
                sp.wholesale_price,
                markup_percent=effective_markup,
                explicit_price=explicit_price,
            )

            local_product.save(update_fields=["is_active", "price", "updated_at"])

            order_item.published_quantity = new_total_published
            order_item.published_at = timezone.now()
            order_item.save(
                update_fields=["published_quantity", "published_at"]
            )

            published.append({
                "order_item_id": order_item.id,
                "supplier_product_id": str(sp.supplier_product_id),
                "product_name": order_item.product_name or local_product.name,
                "published_quantity": publish_qty,
                "total_published_quantity": new_total_published,
                "wholesale_price": str(sp.wholesale_price),
                "markup_percent": str(effective_markup),
                "storefront_price": str(storefront_price),
                "local_product_id": str(local_product.id),
                "local_product_slug": local_product.slug,
            })

        return Response({"published": published, "skipped": skipped})
# ── Delete / cleanup ──────────────────────────────────────────────────
class SupplierOrderDeleteView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, order_id):
        order = SupplierPurchaseOrder.objects.filter(
            supplier_order_id=str(order_id)
        ).first()
        supplier_ref = (
            order.supplier_order_id
            if order and order.supplier_order_id
            else str(order_id)
        )

        remote_warning = None
        if supplier_ref:
            try:
                supplier_client().cancel_order(supplier_ref)
            except SupplierAPIError as exc:
                remote_warning = str(exc)

        if order:
            order.delete()

        return Response(
            {"remote_warning": remote_warning} if remote_warning else {},
            status=status.HTTP_204_NO_CONTENT,
        )


class SupplierOrderCleanupView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        qs = SupplierPurchaseOrder.objects.filter(
            items__isnull=True,
            status__in=[
                "pending",
                "awaiting_payment",
                "pending_payment",
                "confirmed",
            ],
        ).distinct()

        deleted = 0
        for order in qs:
            order.delete()
            deleted += 1
        return Response({"deleted": deleted, "remote_warnings": []})