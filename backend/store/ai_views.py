
import os
import secrets

from datetime import timedelta

from django.db.models import Sum,F
from django.db.models.functions import TruncDate
from django.utils import timezone
from django.utils.dateparse import parse_date

from rest_framework.decorators import (
    api_view,
    permission_classes,
    authentication_classes,
)
from rest_framework.permissions import BasePermission
from rest_framework.response import Response


from django.conf import settings

class AIServicePermission(BasePermission):

    def has_permission(self, request, view):

        expected_token = settings.AI_SERVICE_TOKEN

        authorization = request.headers.get("Authorization", "")

        supplied_token = authorization.removeprefix("Bearer ").strip()

        if not expected_token:
            print("[AI AUTH] Django AI_SERVICE_TOKEN is missing.")
            return False

        valid = (
            authorization.startswith("Bearer ")
            and secrets.compare_digest(
                supplied_token,
                expected_token
            )
        )

        if not valid:
            print("[AI AUTH] Invalid service token received.")

        return valid
@api_view(["GET"])
@authentication_classes([])
@permission_classes([AIServicePermission])
def ai_sales_history(request):
    """
    Return daily paid sales grouped by product.
    """

    from .models import OrderItem

    allowed_statuses = [
        "paid",
        "processing",
        "shipped",
        "delivered",
    ]

    queryset = OrderItem.objects.filter(
        order__status__in=allowed_statuses,
        product__isnull=False,
    )

    product_id = request.query_params.get("product_id")

    if product_id:
        queryset = queryset.filter(product_id=product_id)

    start_date = request.query_params.get("start_date")
    end_date = request.query_params.get("end_date")

    if start_date:
        parsed_start = parse_date(start_date)

        if not parsed_start:
            return Response(
                {"error": "Invalid start_date. Use YYYY-MM-DD."},
                status=400
            )

    if end_date:
        parsed_end = parse_date(end_date)

        if not parsed_end:
            return Response(
                {"error": "Invalid end_date. Use YYYY-MM-DD."},
                status=400
            )

    if not start_date and not end_date:
        parsed_start = timezone.localdate() - timedelta(days=365)

    if start_date:
        queryset = queryset.filter(
            order__created_at__date__gte=parsed_start
        )
    elif not end_date:
        queryset = queryset.filter(
            order__created_at__date__gte=parsed_start
        )

    if end_date:
        queryset = queryset.filter(
            order__created_at__date__lte=parsed_end
        )

    sales = (
        queryset
        .annotate(
            sales_date=TruncDate("order__paid_at"),
            historical_product_name=F("product_name"),
        )
        .values(
            "product_id",
            "historical_product_name",
            "sales_date",
        )
        .annotate(
            quantity_sold=Sum("quantity")
        )
        .order_by("product_id", "sales_date")
    )

    results = [
        {
            "product_id": str(row["product_id"]),
            "product_name": row["historical_product_name"],
            "date": (
                row["sales_date"].isoformat()
                if row["sales_date"]
                else None
            ),
            "quantity_sold": row["quantity_sold"],
        }
        for row in sales
        if row["sales_date"] is not None
    ]

    return Response({
        "count": len(results),
        "results": results
    })


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AIServicePermission])
def ai_inventory_data(request):
    from .models import Product, Inventory

    products = Product.objects.prefetch_related("images").all()

    inventory_rows = []

    for product in products:
        variants = list(product.images.all())

        if variants:
            # Products with variants: each variant has its own stock.
            for variant in variants:
                inventory_rows.append({
                    "item_key": f"variant:{variant.id}",
                    "inventory_type": "variant",
                    "product_id": str(product.id),
                    "product_name": product.name,
                    "variant_id": str(variant.id),
                    "color": variant.color,
                    "size": variant.size,
                    "sku": variant.sku,
                    "stock": variant.stock,
                    "reorder_level": variant.reorder_level,
                })

        else:
            # Products without variants: use Inventory stock.
            inventory = Inventory.objects.filter(
                product_id=product.id
            ).first()

            inventory_rows.append({
                "item_key": f"product:{product.id}",
                "inventory_type": "product",
                "product_id": str(product.id),
                "product_name": product.name,
                "variant_id": None,
                "color": "",
                "size": "",
                "sku": "",
                "stock": inventory.stock if inventory else 0,
                "reorder_level": (
                    inventory.reorder_level if inventory else 5
                ),
            })

    return Response({
        "success": True,
        "count": len(inventory_rows),
        "generated_at": timezone.now().isoformat(),
        "inventory": inventory_rows,
    })
