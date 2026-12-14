# integrations/models.py
import uuid
from django.db import models

class SupplierConnection(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100, help_text="Name of the supplier")
    
    # The URL where the buyer sends API requests (e.g., https://supplier.com/api/)
    base_url = models.URLField(max_length=500)
    
    # The API Key the buyer copied from the supplier's dashboard
    api_key = models.CharField(max_length=255, help_text="The sk_live_... token")
    
    default_markup_percent = models.DecimalField(max_digits=5, decimal_places=2, default=20)
    currency = models.CharField(max_length=3, default="ETB")
    is_active = models.BooleanField(default=True)
    
    last_synced_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.name