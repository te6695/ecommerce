import requests
from django.conf import settings

class SupplierAPIError(Exception):
    pass

class SupplierClient:
    def __init__(self, connection):
        self.connection = connection
        self.base_url = connection.base_url.rstrip("/")
        self.session = requests.Session()
        # Here is where the API key is used
        self.session.headers.update({
            "Authorization": f"Bearer {connection.api_key}",
            "Accept": "application/json",
            "Content-Type": "application/json",
        })

    def test_connection(self):
        """Ping the supplier to see if the API key is valid."""
        try:
            # Assuming supplier has an endpoint to check auth
            resp = self.session.get(f"{self.base_url}/api/profile/")
            resp.raise_for_status()
            return True, "Connection successful!"
        except requests.RequestException as e:
            return False, f"Failed to connect: {str(e)}"

    def list_products(self, page=1):
        try:
            resp = self.session.get(f"{self.base_url}/api/products/", params={"page": page})
            resp.raise_for_status()
            return resp.json()
        except requests.RequestException as e:
            raise SupplierAPIError(f"Error fetching products: {str(e)}")

    def create_order(self, payload):
        """Push order to supplier."""
        try:
            resp = self.session.post(f"{self.base_url}/api/orders/", json=payload)
            resp.raise_for_status()
            return resp.json()
        except requests.RequestException as e:
            raise SupplierAPIError(f"Error creating order: {str(e)}")