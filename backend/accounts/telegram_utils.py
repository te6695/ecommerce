import logging
import requests
from django.conf import settings

logger = logging.getLogger(__name__)

_API = "https://api.telegram.org/bot{token}/{method}"


def tg_call(method: str, payload: dict, timeout=10):
    token = getattr(settings, "TELEGRAM_BOT_TOKEN", "")
    if not token:
        logger.warning("TELEGRAM_BOT_TOKEN not configured")
        return None
    try:
        r = requests.post(_API.format(token=token, method=method), json=payload, timeout=timeout)
        if not r.ok:
            logger.warning(f"[TG] {method} failed: {r.status_code} {r.text[:200]}")
        return r.json() if r.ok else None
    except requests.RequestException as e:
        logger.warning(f"[TG] {method} exception: {e}")
        return None


def send_message(chat_id, text, parse_mode="Markdown", reply_markup=None):
    payload = {"chat_id": chat_id, "text": text}
    if parse_mode:
        payload["parse_mode"] = parse_mode
    if reply_markup:
        payload["reply_markup"] = reply_markup
    return tg_call("sendMessage", payload)


def forward_message(to_chat_id, from_chat_id, message_id):
    return tg_call("forwardMessage", {
        "chat_id": to_chat_id,
        "from_chat_id": from_chat_id,
        "message_id": message_id,
    })


def is_admin_chat(chat_id):
    return int(chat_id) in getattr(settings, "TELEGRAM_ADMIN_IDS", [])


def notify_user_telegram(user, title, message, link=None):
    """Push to Telegram AND create the in-app Notification row (web push)."""
    from accounts.models import Notification, TelegramSettings

    if not user.telegram_chat_id:
        return False
    if not TelegramSettings.load().order_notifications_enabled:
        return False

    text = f"*{title}*\n\n{message}"
    if link:
        text += f"\n\n[Open store]({link})"
    send_message(user.telegram_chat_id, text)

    Notification.objects.create(
        user=user,
        notification_type="order",
        title=title,
        message=message,
        link=link or "",
    )
    return True