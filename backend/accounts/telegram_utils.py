import logging
import requests
from django.conf import settings

logger = logging.getLogger(__name__)

_API = "https://api.telegram.org/bot{token}/{method}"


def _bot_token() -> str:
    return (getattr(settings, "TELEGRAM_BOT_TOKEN", "") or "").strip().strip('"').strip("'")


def tg_call(method: str, payload: dict, timeout=10):
    token = _bot_token()
    if not token:
        logger.warning("TELEGRAM_BOT_TOKEN not configured")
        return None
    try:
        r = requests.post(
            _API.format(token=token, method=method),
            json=payload,
            timeout=timeout,
        )
        if not r.ok:
            logger.warning(f"[TG] {method} failed: {r.status_code} {r.text[:200]}")
        return r.json() if r.ok else None
    except requests.RequestException as e:
        logger.warning(f"[TG] {method} exception: {e}")
        return None


def send_message(chat_id, text, parse_mode="Markdown", reply_markup=None):
    payload = {"chat_id": chat_id, "text": text[:4096]}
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
    try:
        return int(chat_id) in getattr(settings, "TELEGRAM_ADMIN_IDS", [])
    except (TypeError, ValueError):
        return False


def notify_user_telegram(user, title, message, link=None, buttons=None):
    """
    Push to Telegram AND create the in-app Notification row (web push).
    Respects user.telegram_notifications_enabled (/mute) and the global
    order_notifications_enabled toggle.
    """
    from accounts.models import Notification, TelegramSettings

    if not getattr(user, "telegram_notifications_enabled", True):
        return False
    if not user.telegram_chat_id:
        return False
    if not TelegramSettings.load().order_notifications_enabled:
        return False

    text = f"*{title}*\n\n{message}"
    if link:
        text += f"\n\n[Open store]({link})"

    reply_markup = {"inline_keyboard": buttons} if buttons else None
    send_message(user.telegram_chat_id, text, reply_markup=reply_markup)

    Notification.objects.create(
        user=user,
        notification_type="order",
        title=title,
        message=message,
        link=link or "",
    )
    return True