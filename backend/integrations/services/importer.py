import logging
from decimal import Decimal, ROUND_HALF_UP

from django.db import transaction
from django.utils import timezone
from django.utils.text import slugify

from store.models import Category, Inventory, Product, ProductImage

from .client import SupplierAPIError, SupplierClient

logger = logging.getLogger(__name__)


def _slugify_unique(model, base, max_length=220, fallback="item"):
    base = slugify(base)[:max_length] or fallback
    slug = base
    i = 2
    while model.objects.filter(slug=slug).exists():
        slug = f"{base[: max_length - len(str(i)) - 1]}-{i}"
        i += 1
    return slug


def _apply_markup(price, percent):
    if price is None:
        return None
    price = Decimal(str(price))
    factor = (Decimal("100") + Decimal(str(percent))) / Decimal("100")
    return (price * factor).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _results(data):
    if isinstance(data, dict) and "results" in data:
        return data["results"], data.get("next")
    return data, None


# ------------------------------------------------------------------
# Categories
# ------------------------------------------------------------------
def import_categories(connection, log=None):
    client = SupplierClient(connection)
    page, next_url = 1, True
    created = updated = 0

    while next_url:
        data = client.list_categories() if page == 1 else client._request("GET", next_url.replace(connection.base_url.rstrip("/"), ""))
        items, nxt = _results(data)
        for item in items:
            with transaction.atomic():
                _, was_created = Category.objects.update_or_create(
                    source_connection=connection,
                    source_category_id=str(item["id"]),
                    defaults={
                        "name": item["name"][:120],
                        "description": item.get("description", ""),
                        "is_active": item.get("is_active", True),
                        "slug": _slugify_unique(Category, item["name"], 140, "category"),
                    },
                )
            if was_created:
                created += 1
            else:
                updated += 1
        page += 1
        next_url = nxt

    if log:
        log.categories_created = created
        log.categories_updated = updated
        log.save(update_fields=["categories_created", "categories_updated"])
    return created, updated


# ------------------------------------------------------------------
# Products
# ------------------------------------------------------------------
def import_products(connection, log=None):
    client = SupplierClient(connection)
    page, next_url = 1, True
    created = updated = skipped = 0

    while next_url:
        data = (
            client.list_products(page=page)
            if page == 1
            else client._request("GET", next_url.replace(connection.base_url.rstrip("/"), ""))
        )
        items, nxt = _results(data)
        for item in items:
            result = _upsert_product(connection, item)
            if result == "created":
                created += 1
            elif result == "updated":
                updated += 1
            else:
                skipped += 1
        page += 1
        next_url = nxt

    connection.last_synced_at = timezone.now()
    connection.save(update_fields=["last_synced_at"])

    if log:
        log.products_created = created
        log.products_updated = updated
        log.products_skipped = skipped
        log.save(update_fields=["products_created", "products_updated", "products_skipped"])
    return created, updated, skipped


@transaction.atomic
def _upsert_product(connection, payload):
    # Resolve category
    cat = Category.objects.filter(
        source_connection=connection,
        source_category_id=str(payload["category_id"]),
    ).first()
    if not cat:
        logger.warning("Skipping product %s: category %s not imported",
                       payload.get("sku"), payload.get("category_id"))
        return "skipped"

    retail_price = _apply_markup(payload["wholesale_price"], connection.default_markup_percent)
    discount_price = _apply_markup(payload.get("discount_price"), connection.default_markup_percent)

    product, was_created = Product.objects.update_or_create(
        source_connection=connection,
        source_product_id=str(payload["id"]),
        defaults={
            "name": payload["name"][:200],
            "name_am": payload.get("name_am", "")[:255],
            "description": payload.get("description", ""),
            "brand": payload.get("brand", "")[:120],
            "tags": payload.get("tags", "")[:255],
            "category": cat,
            "price": retail_price,
            "discount_price": discount_price,
            "moq": max(1, int(payload.get("minimum_order_quantity", 1))),
            "is_active": payload.get("is_active", True),
            "is_imported": True,
            "source_sku": payload["sku"][:64],
            "slug": _slugify_unique(
                Product, f"{connection.name}-{payload['name']}", 220, "product"
            ),
        },
    )

    _sync_product_images(product, payload.get("images", []))

    # Inventory: fallback only if no images carry stock
    has_image_stock = any(int(img.get("stock", 0)) > 0 for img in payload.get("images", []))
    if not has_image_stock:
        Inventory.objects.update_or_create(
            product=product,
            defaults={"stock": int(payload.get("stock", 0))},
        )

    return "created" if was_created else "updated"


def _sync_product_images(product, images):
    seen_ids = set()
    for idx, img in enumerate(images):
        source_id = str(img["id"])
        seen_ids.add(source_id)
        ProductImage.objects.update_or_create(
            product=product,
            source_image_id=source_id,
            defaults={
                "color": img.get("color", "")[:60],
                "size": img.get("size", "")[:40],
                "sku": img.get("sku", "")[:120],
                "stock": int(img.get("stock", 0)),
                "is_primary": idx == 0,
                "order": idx,
                "alt_text": f"{product.name} - {img.get('color', '')}",
            },
        )
    # Remove images the supplier no longer exposes
    product.images.exclude(source_image_id__in=seen_ids).delete()