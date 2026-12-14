from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import SupplierConnectionViewSet, SupplierWebhookView

router = DefaultRouter()
router.register(r"supplier-connections", SupplierConnectionViewSet, basename="supplier-connection")

urlpatterns = [
    path("", include(router.urls)),
    path("webhooks/<uuid:connection_id>/", SupplierWebhookView.as_view(), name="supplier-webhook"),
]