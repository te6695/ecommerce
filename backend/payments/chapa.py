import requests
import logging
from django.conf import settings

logger = logging.getLogger(__name__)

CHAPA_BASE = settings.CHAPA_BASE_URL


def _headers():
    return {
        "Authorization": f"Bearer {settings.CHAPA_SECRET_KEY}",
        "Content-Type": "application/json",
    }


def _flatten_message(raw):
    """Convert any Chapa error structure into a single string."""
    if raw is None:
        return "Unknown Chapa error"
    if isinstance(raw, str):
        return raw
    parts = []
    for k, v in raw.items():
        if isinstance(v, dict):
            for k2, v2 in v.items():
                parts.append(f"{k}.{k2}: {v2}")
        elif isinstance(v, list):
            parts.append(f"{k}: {', '.join(str(x) for x in v)}")
        else:
            parts.append(f"{k}: {v}")
    return " | ".join(parts)


def initialize_payment(order, user, callback_url, return_url):
    tx_ref = f"order-{order.id}"

    payload = {
        "amount": str(order.total_amount),
        "currency": "ETB",
        "email": user.email,
        "first_name": (user.full_name or "Customer").split(" ")[0],
        "last_name": (user.full_name or "User").split(" ")[-1],
        "phone_number": user.phone or "0911000000",
        "tx_ref": tx_ref,
        "callback_url": callback_url,
        "return_url": return_url,
        "customization": {
            # FIXED: "Shop Purchase" is under 16 characters max limit
            "title": "Shop Purchase",
            # FIXED: Removed forbidden '#' character to pass Chapa syntax validation checks
            "description": f"Payment for order id {str(order.id)[:8]}",
        },
    }

    logger.info(f"[Chapa] init tx_ref={tx_ref} amount={order.total_amount}")

    try:
        r = requests.post(
            f"{CHAPA_BASE}/transaction/initialize",
            json=payload,
            headers=_headers(),
            timeout=20,
        )
        data = r.json()
        logger.info(f"[Chapa] init response status={r.status_code} body={data}")
    except Exception as e:
        logger.exception("[Chapa] network error")
        return {"status": "error", "message": f"Network error: {e}"}

    if data.get("status") == "success":
        return {
            "status": "success",
            "checkout_url": data["data"]["checkout_url"],
            "tx_ref": tx_ref,
        }

    return {
        "status": "error",
        "message": _flatten_message(data.get("message")),
    }


def verify_payment(tx_ref):
    try:
        r = requests.get(
            f"{CHAPA_BASE}/transaction/verify/{tx_ref}",
            headers=_headers(),
            timeout=20,
        )
        return r.json()
    except Exception as e:
        return {"status": "error", "message": f"Network error: {e}"}
