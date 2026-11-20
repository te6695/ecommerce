from django.conf import settings
from django.utils import timezone

from .models import Notification, User


def notify_user(
    user,
    notification_type,
    title,
    message,
    link="",
    dedupe_key="",
    metadata=None,
):
    if not user or not user.is_active:
        return None

    if dedupe_key:
        existing = Notification.objects.filter(
            user=user,
            dedupe_key=dedupe_key,
        ).exists()

        if existing:
            return None

    return Notification.objects.create(
        user=user,
        notification_type=notification_type,
        title=title,
        message=message,
        link=link,
        dedupe_key=dedupe_key,
        metadata=metadata or {},
    )


def notify_staff(
    permission_code,
    notification_type,
    title,
    message,
    link="",
    dedupe_key="",
    metadata=None,
):
    users = (
        User.objects
        .filter(
            is_active=True,
            role__isnull=False,
        )
        .select_related("role")
    )

    created = []

    for user in users:
        if user.has_perm_code(permission_code):
            notification = notify_user(
                user=user,
                notification_type=notification_type,
                title=title,
                message=message,
                link=link,
                dedupe_key=dedupe_key,
                metadata=metadata,
            )

            if notification:
                created.append(notification)

    return created


def notify_staff_any_permission(
    permission_codes,
    notification_type,
    title,
    message,
    link="",
    dedupe_key="",
    metadata=None,
):
    users = (
        User.objects
        .filter(
            is_active=True,
            role__isnull=False,
        )
        .select_related("role")
    )

    created = []

    for user in users:
        if any(user.has_perm_code(code) for code in permission_codes):
            notification = notify_user(
                user=user,
                notification_type=notification_type,
                title=title,
                message=message,
                link=link,
                dedupe_key=dedupe_key,
                metadata=metadata,
            )

            if notification:
                created.append(notification)

    return created


def notify_payment_success(user, order, ticket_link):
    order_id = str(order.id)

    return notify_user(
        user=user,
        notification_type="payment_success",
        title="Payment successful",
        message=(
            f"Your payment for order #{order_id[:8].upper()} "
            f"was completed successfully."
        ),
        link=ticket_link,
        dedupe_key=f"payment-success:{order.id}",
        metadata={
            "event": "payment_success",
            "order_id": order_id,
            "ticket_link": ticket_link,
            "amount": str(order.total_amount),
        },
    )


def notify_payment_failed(user, order, failure_reason):
    order_id = str(order.id)

    reason = (
        str(failure_reason).strip()
        if failure_reason
        else "The payment provider did not provide a specific reason."
    )

    return notify_user(
        user=user,
        notification_type="payment_failed",
        title="Payment failed",
        message=(
            f"Payment for order #{order_id[:8].upper()} failed. "
            f"Reason: {reason}"
        ),
        link=f"/checkout?order={order_id}",
        dedupe_key=f"payment-failed:{order.id}:{reason}",
        metadata={
            "event": "payment_failed",
            "order_id": order_id,
            "reason": reason,
        },
    )


def notify_abandoned_cart(user, cart, item_count):
    cart_id = str(cart.id)

    return notify_user(
        user=user,
        notification_type="abandoned_cart",
        title="You still have items in your cart",
        message=(
            f"You have {item_count} item(s) waiting in your cart. "
            "Complete your checkout before they are gone."
        ),
        link="/cart",
        dedupe_key=f"abandoned-cart:{cart.id}",
        metadata={
            "event": "abandoned_cart",
            "cart_id": cart_id,
            "item_count": item_count,
        },
    )


def notify_refund_deadline(
    user,
    order,
    warranty_days,
    hours_remaining,
    refund_link,
):
    order_id = str(order.id)

    if hours_remaining == 24:
        remaining_text = "24 hours"
    elif hours_remaining == 6:
        remaining_text = "6 hours"
    else:
        remaining_text = f"{hours_remaining} hours"

    return notify_user(
        user=user,
        notification_type="refund_deadline",
        title="Refund deadline approaching",
        message=(
            f"You have {remaining_text} remaining to request a refund "
            f"for order #{order_id[:8].upper()}."
        ),
        link=refund_link,
        dedupe_key=(
            f"refund-deadline:{order.id}:"
            f"{warranty_days}:{hours_remaining}"
        ),
        metadata={
            "event": "refund_deadline",
            "order_id": order_id,
            "warranty_days": warranty_days,
            "hours_remaining": hours_remaining,
        },
    )


def notify_price_discount(
    user,
    product,
    old_price,
    new_price,
):
    old_value = float(old_price)
    new_value = float(new_price)

    if old_value <= new_value:
        return None

    discount_percent = round(
        ((old_value - new_value) / old_value) * 100,
        2,
    )

    return notify_user(
        user=user,
        notification_type="price_discount",
        title="Price dropped",
        message=(
            f"{product.name} is now {new_value} ETB, "
            f"down from {old_value} ETB "
            f"({discount_percent}% off)."
        ),
        link=f"/product/{product.slug}",
        dedupe_key=(
            f"price-discount:{product.id}:"
            f"{old_value}:{new_value}"
        ),
        metadata={
            "event": "price_discount",
            "product_id": str(product.id),
            "product_name": product.name,
            "old_price": old_value,
            "new_price": new_value,
            "discount_percent": discount_percent,
        },
    )


def notify_price_discount_to_interested_customers(
    product,
    old_price,
    new_price,
):
    from store.models import CartItem, ProductView

    user_ids = set(
        ProductView.objects.filter(
            product=product,
        ).values_list("user_id", flat=True)
    )

    user_ids.update(
        CartItem.objects.filter(
            product=product,
        ).values_list("cart__user_id", flat=True)
    )

    if not user_ids:
        return []

    customers = (
        User.objects
        .filter(
            id__in=user_ids,
            is_active=True,
            role__name="customer",
        )
    )

    created = []

    for user in customers:
        notification = notify_price_discount(
            user=user,
            product=product,
            old_price=old_price,
            new_price=new_price,
        )

        if notification:
            created.append(notification)

    return created


def notify_refund_request(refund):
    order = refund.order
    user = order.user

    order_id = str(order.id)
    refund_id = str(refund.id)

    return notify_staff(
        permission_code="manage_refunds",
        notification_type="refund_request",
        title="Refund request received",
        message=(
            f"Customer {user.full_name or user.email} "
            f"requested a refund for order "
            f"#{order_id[:8].upper()}."
        ),
        link=f"/staff/refunds/{refund_id}",
        dedupe_key=f"refund-request:{refund.id}",
        metadata={
            "event": "refund_request",
            "refund_id": refund_id,
            "order_id": order_id,
            "customer_id": str(user.id),
            "customer_email": user.email,
        },
    )


def notify_delivery_verification_overdue(order):
    user = order.user
    order_id = str(order.id)

    return notify_staff_any_permission(
        permission_codes=[
            "review_shipping",
            "ensure_shipping",
        ],
        notification_type="delivery_verification_overdue",
        title="Delivery verification overdue",
        message=(
            f"Customer {user.full_name or user.email} "
            f"has not verified delivery for order "
            f"#{order_id[:8].upper()} within the allowed time."
        ),
        link=f"/staff/orders/{order_id}",
        dedupe_key=f"delivery-verification-overdue:{order.id}",
        metadata={
            "event": "delivery_verification_overdue",
            "order_id": order_id,
            "customer_id": str(user.id),
            "customer_email": user.email,
        },
    )


def notify_chat_queue(customer, queue_count):
    if queue_count <= 0:
        return []

    if queue_count > 1:
        title = "Multiple customers waiting in chat"
        message = (
            f"There are currently {queue_count} customers "
            "waiting in the chat queue."
        )
    else:
        title = "Customer waiting in chat"
        message = "A customer is waiting in the chat queue."

    return notify_staff(
        permission_code="manage_refunds",
        notification_type="chat_queue",
        title=title,
        message=message,
        link="/staff/chats",
        dedupe_key=f"chat-queue:{queue_count}",
        metadata={
            "event": "chat_queue",
            "queue_count": queue_count,
            "customer_id": (
                str(customer.id) if customer else None
            ),
        },
    )


def notify_frequent_purchase(
    product,
    purchase_count,
    period_hours=24,
    threshold=5,
):
    if purchase_count < threshold:
        return []

    bucket = timezone.now().strftime("%Y-%m-%d")

    return notify_staff(
        permission_code="manage_inventory",
        notification_type="frequent_purchase",
        title="Frequently purchased product",
        message=(
            f"{product.name} has been purchased "
            f"{purchase_count} time(s) in the last "
            f"{period_hours} hours."
        ),
        link=f"/staff/inventory?product={product.id}",
        dedupe_key=(
            f"frequent-purchase:{product.id}:"
            f"{period_hours}:{threshold}:{bucket}"
        ),
        metadata={
            "event": "frequent_purchase",
            "product_id": str(product.id),
            "product_name": product.name,
            "purchase_count": purchase_count,
            "period_hours": period_hours,
            "threshold": threshold,
        },
    )


def notify_low_stock(inventory):
    product = inventory.product

    if inventory.stock <= 0:
        return []

    if inventory.stock > inventory.reorder_level:
        return []

    return notify_staff(
        permission_code="manage_inventory",
        notification_type="low_stock",
        title="Low stock",
        message=(
            f"{product.name} has only {inventory.stock} "
            f"unit(s) remaining. Reorder level: "
            f"{inventory.reorder_level}."
        ),
        link="/staff/inventory",
        dedupe_key=f"low-stock:inventory:{product.id}:{inventory.stock}",
        metadata={
            "event": "low_stock",
            "product_id": str(product.id),
            "stock": inventory.stock,
            "reorder_level": inventory.reorder_level,
        },
    )


def notify_low_stock_image(product_image):
    if product_image.stock <= 0:
        return []

    if product_image.stock > product_image.reorder_level:
        return []

    return notify_staff(
        permission_code="manage_inventory",
        notification_type="low_stock",
        title="Low stock",
        message=(
            f"{product_image.product.name} "
            f"({product_image.color or 'default'}"
            f"{' / ' + product_image.size if product_image.size else ''}) "
            f"has only {product_image.stock} unit(s) remaining. "
            f"Reorder level: {product_image.reorder_level}."
        ),
        link=(
            f"/staff/inventory?product="
            f"{product_image.product_id}"
        ),
        dedupe_key=(
            f"low-stock:image:{product_image.id}:"
            f"{product_image.stock}"
        ),
        metadata={
            "event": "low_stock",
            "product_id": str(product_image.product_id),
            "product_image_id": str(product_image.id),
            "stock": product_image.stock,
            "reorder_level": product_image.reorder_level,
            "color": product_image.color,
            "size": product_image.size,
        },
    )