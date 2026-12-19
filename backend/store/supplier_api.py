# store/supplier_api.py

import re
import requests
from django.conf import settings


class SupplierAPIError(Exception):
    pass

def _summarize_error_body(response):
    try:
        data = response.json()
        if isinstance(data, dict):
            for key in ("detail", "error", "message"):
                if data.get(key):
                    return str(data[key])
            return str(data)
        return str(data)
    except ValueError:
        text = (response.text or "").strip()
        if text.startswith("<!DOCTYPE") or text.startswith("<html"):
            title_match = re.search(
                r"<title[^>]*>(.*?)</title>", text, re.IGNORECASE | re.DOTALL
            )
            if title_match and title_match.group(1).strip():
                return title_match.group(1).strip()[:200]
            return "Supplier server returned an HTML error page."
        return text[:300] or "No error details provided."


class SupplierAPI:
    def __init__(self):
        self.base_url = getattr(
            settings, "SUPPLIER_API_BASE_URL", ""
        ).strip().rstrip("/")

        self.api_key = getattr(
            settings, "SUPPLIER_API_KEY", ""
        ).strip()

        if not self.base_url:
            raise SupplierAPIError("Supplier API base URL is not configured.")
        if not self.api_key:
            raise SupplierAPIError("Supplier API key is not configured.")

        self.session = requests.Session()
        self.session.headers.update({
            "X-Buyer-API-Key": self.api_key,
            "Accept": "application/json",
            "Content-Type": "application/json",
        })

    def request(self, method, path, params=None, data=None):
        url = f"{self.base_url}/{path.lstrip('/')}"
        try:
            response = self.session.request(
                method=method,
                url=url,
                params=params,
                json=data,
                timeout=(5, 30),
            )
        except requests.RequestException as exc:
            raise SupplierAPIError(f"Could not connect to supplier: {exc}") from exc

        if response.status_code >= 400:
            detail = _summarize_error_body(response)
            raise SupplierAPIError(
                f"Supplier API returned {response.status_code}: {detail}"
            )

        if response.status_code == 204 or not response.content:
            return {}

        try:
            return response.json()
        except ValueError as exc:
            raise SupplierAPIError("Supplier returned an invalid response.") from exc

    # ── Identity ──────────────────────────────────────────────────────
    def identity(self):
        return self.request("GET", "buyer-integration/me/")

    # ── Catalog ───────────────────────────────────────────────────────
    def categories(self):
        return self.request("GET", "buyer-api/v1/categories/")

    def products(self, **params):
        return self.request("GET", "buyer-api/v1/products/", params=params)

    def product_detail(self, product_id):
        return self.request("GET", f"buyer-api/v1/products/{product_id}/")

    # ── Cart ──────────────────────────────────────────────────────────
    def cart(self):
        return self.request("GET", "buyer-api/v1/cart/")

    def add_cart_item(self, product_id, quantity, color_id=None):
        data = {"product_id": product_id, "quantity": quantity}
        if color_id is not None:
            data["color_id"] = color_id
        return self.request("POST", "buyer-api/v1/cart/", data=data)

    def update_cart_item(self, item_id, quantity):
        return self.request(
            "PATCH",
            f"buyer-api/v1/cart/items/{item_id}/",
            data={"quantity": quantity},
        )

    def delete_cart_item(self, item_id):
        return self.request("DELETE", f"buyer-api/v1/cart/items/{item_id}/")

    # ── Orders ────────────────────────────────────────────────────────
    def orders(self, **params):
        return self.request("GET", "buyer-api/v1/orders/", params=params)

    def create_order(self):
        return self.request("POST", "buyer-api/v1/orders/", data={})

    def order_detail(self, order_number):
        return self.request("GET", f"buyer-api/v1/orders/{order_number}/")

    def cancel_order(self, order_number):
        return self.request(
            "POST", f"buyer-api/v1/orders/{order_number}/cancel/", data={}
        )

    # ── Payments (supplier-side Chapa) ────────────────────────────────
    def initialize_order_payment(self, order_number):
        return self.request(
            "POST",
            f"buyer-api/v1/orders/{order_number}/payment/initialize/",
            data={},
        )

    def verify_order_payment(self, order_number):
        return self.request(
            "POST",
            f"buyer-api/v1/orders/{order_number}/payment/verify/",
            data={},
        )
        # ── Delivery QR (supplier's per-unit token endpoints) ─────────────
    def delivery_qr_preview(self, token):
        return self.request("GET", f"buyer-api/v1/delivery/{token}/")

    def delivery_qr_confirm(self, token):
        return self.request(
            "POST",
            f"buyer-api/v1/delivery/{token}/confirm/",
            data={},
        )