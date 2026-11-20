from datetime import timedelta

from django.conf import settings
from django.core.management.base import BaseCommand
from django.db.models import Max
from django.utils import timezone

from accounts.notification_service import (
    notify_abandoned_cart,
    notify_refund_deadline,
    notify_delivery_verification_overdue,
)

from accounts.models import User
from store.models import (
    Cart,
    Order,
)


class Command(BaseCommand):
    help = "Process scheduled customer and staff notifications."

    def handle(self, *args, **options):
        now = timezone.now()

        self.process_abandoned_carts(now)
        self.process_refund_deadlines(now)
        self.process_delivery_verification(now)

        self.stdout.write(
            self.style.SUCCESS(
                "Notification processing completed."
            )
        )

    def process_abandoned_carts(self, now):
        cutoff = now - timedelta(hours=1)

        carts = (
            Cart.objects
            .filter(items__isnull=False)
            .annotate(
                latest_item_added=Max(
                    "items__added_at"
                )
            )
            .filter(
                latest_item_added__lte=cutoff
            )
            .select_related("user")
            .prefetch_related("items")
        )

        for cart in carts:
            if not cart.user.is_active:
                continue

            item_count = cart.items.count()

            if item_count == 0:
                continue

            # If the customer already created a pending order
            # after the last cart activity, they have started
            # checkout, so don't send abandoned-cart notification.
            latest_item_added = (
                cart.items.order_by(
                    "-added_at"
                ).values_list(
                    "added_at",
                    flat=True,
                ).first()
            )

            if not latest_item_added:
                continue

            checkout_started = Order.objects.filter(
                user=cart.user,
                status="pending",
                created_at__gte=latest_item_added,
            ).exists()

            if checkout_started:
                continue

            notify_abandoned_cart(
                user=cart.user,
                cart=cart,
                item_count=item_count,
            )

    def process_refund_deadlines(self, now):
        orders = (
            Order.objects
            .filter(
                status="delivered",
                confirmed_by_customer=True,
                warranty_expires_at__isnull=False,
                warranty_expires_at__gt=now,
            )
            .select_related("user")
        )

        for order in orders:
            remaining = (
                order.warranty_expires_at - now
            ).total_seconds()

            warranty_hours = order.warranty_hours

            # 7-day electronics warranty:
            # notify at 24 hours remaining.
            if warranty_hours == 168:
                target_hours = 24

            # 1-day normal warranty:
            # notify at 6 hours remaining.
            elif warranty_hours == 24:
                target_hours = 6

            else:
                continue

            target_seconds = (
                target_hours * 60 * 60
            )

            # The command should normally run every few minutes.
            # This window prevents missing the exact target second.
            window_seconds = 15 * 60

            if (
                target_seconds - window_seconds
                <= remaining
                <= target_seconds
            ):
                notify_refund_deadline(
                    user=order.user,
                    order=order,
                    warranty_days=(
                        warranty_hours // 24
                    ),
                    hours_remaining=target_hours,
                    refund_link=(
                        f"/orders/{order.id}/refund"
                    ),
                )

    def process_delivery_verification(self, now):
        allowed_hours = getattr(
            settings,
            "SHIPPING_CONFIRMATION_HOURS",
            24,
        )

        cutoff = now - timedelta(
            hours=allowed_hours
        )

        orders = (
            Order.objects
            .filter(
                status__in=[
                    "paid",
                    "processing",
                    "shipped",
                ],
                confirmed_by_customer=False,
                paid_at__isnull=False,
                paid_at__lte=cutoff,
            )
            .select_related("user")
        )

        for order in orders:
            notify_delivery_verification_overdue(
                order
            )