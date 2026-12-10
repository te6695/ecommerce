from django.db.models.signals import post_save, pre_save
from django.dispatch import receiver
from store.models import Order
from accounts.telegram_utils import notify_user_telegram

_STATUS_TITLES = {
    "pending": "Order received",
    "paid": "Payment confirmed",
    "processing": "Order is being prepared",
    "shipped": "Order shipped",
    "delivered": "Order delivered",
    "cancelled": "Order cancelled",
    "refund_requested": "Refund requested",
}

@receiver(pre_save, sender=Order)
def _cache_old_status(sender, instance, **kwargs):
    if instance.pk:
        instance._old_status = (
            Order.objects.filter(pk=instance.pk).values_list("status", flat=True).first()
        )

@receiver(post_save, sender=Order)
def _notify_status(sender, instance, created, **kwargs):
    status = instance.status
    title = _STATUS_TITLES.get(status, f"Order update: {status}")

    if created:
        notify_user_telegram(
            instance.user,
            "Order confirmed",
            f"#{str(instance.id)[:8].upper()} — {instance.total_amount} ETB",
            link=f"/orders/{instance.id}",
        )
        return

    if getattr(instance, "_old_status", None) == status:
        return

    notify_user_telegram(
        instance.user,
        title,
        f"#{str(instance.id)[:8].upper()} is now *{status}*.",
        link=f"/orders/{instance.id}",
    )