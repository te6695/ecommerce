from django.urls import path
from .views import (
    CheckDeliverabilityView, GeocodeView,
    DeliveryZoneListCreateView, DeliveryZoneDetailView,
    BlockedAddressListCreateView, BlockedAddressDetailView,
    DeliveryCheckLogListView,PublicActiveZonesView
)

urlpatterns = [
    path("check/", CheckDeliverabilityView.as_view()),
    path("geocode/", GeocodeView.as_view()),

    path("zones/", DeliveryZoneListCreateView.as_view()),
    path("zones/<uuid:zone_id>/", DeliveryZoneDetailView.as_view()),

    path("blocked/", BlockedAddressListCreateView.as_view()),
    path("blocked/<uuid:addr_id>/", BlockedAddressDetailView.as_view()),

    path("logs/", DeliveryCheckLogListView.as_view()),
    path("public-zones/", PublicActiveZonesView.as_view()),
]