from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated, AllowAny

from accounts.permissions import HasPermCode   
from .models import DeliveryZone, BlockedAddress, DeliveryCheckLog
from .serializers import (
    DeliveryZoneSerializer, BlockedAddressSerializer,
    DeliverabilityQuerySerializer, DeliveryCheckLogSerializer,
)
from .services import check_deliverability, geocode_address

# Permission codes used here — add to PermissionCatalog:
#   "manage_delivery_zones"  (order manager)
#   "view_delivery_zones"    (any staff)
#   "check_deliverability"   (customer checkout)
MANAGE_PERM = "manage_delivery_zones"
VIEW_PERM = "view_delivery_zones"


# ---------------- PUBLIC: check an address ----------------
class CheckDeliverabilityView(APIView):
    """
    POST /locations/check/
    Public (or authenticated) — used at checkout.
    Body: {"address": "..."} OR {"latitude": .., "longitude": ..}
    """
    permission_classes = [AllowAny]

    def post(self, request):
        s = DeliverabilityQuerySerializer(data=request.data)
        s.is_valid(raise_exception=True)
        user = request.user if request.user.is_authenticated else None

        res = check_deliverability(
            latitude=s.validated_data.get("latitude"),
            longitude=s.validated_data.get("longitude"),
            address=s.validated_data.get("address"),
            user=user,
        )
        code = 200 if res.deliverable else 200  # always 200; client reads flag
        return Response(res.as_dict(), status=code)


# ---------------- GEOCODE helper for admin UI ----------------
class GeocodeView(APIView):
    """GET /locations/geocode/?q=<address> — used by map picker."""
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = MANAGE_PERM

    def get(self, request):
        q = request.query_params.get("q", "").strip()
        if not q:
            return Response({"error": "q is required."}, status=400)
        lat, lng = geocode_address(q)
        if lat is None:
            return Response({"error": "Not found."}, status=404)
        return Response({"latitude": lat, "longitude": lng})


# ---------------- ZONE CRUD (order manager) ----------------
class DeliveryZoneListCreateView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = MANAGE_PERM

    def get(self, request):
        qs = DeliveryZone.objects.all()
        if request.query_params.get("active") == "true":
            qs = qs.filter(is_active=True)
        return Response(DeliveryZoneSerializer(qs, many=True).data)

    def post(self, request):
        s = DeliveryZoneSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        s.save(created_by=request.user)
        return Response(s.data, status=201)




class DeliveryZoneDetailView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = MANAGE_PERM

    def patch(self, request, zone_id):
        try:
            obj = DeliveryZone.objects.get(id=zone_id)
        except DeliveryZone.DoesNotExist:
            return Response({"error": "Zone not found"}, status=404)

        # The serializer handles validation.
        # Because `stations` is a JSONField, DRF will safely update the whole array.
        s = DeliveryZoneSerializer(obj, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        return Response(s.data)

# ---------------- BLOCKED ADDRESS CRUD ----------------
class BlockedAddressListCreateView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = MANAGE_PERM

    def get(self, request):
        return Response(
            BlockedAddressSerializer(
                BlockedAddress.objects.all(), many=True
            ).data
        )

    def post(self, request):
        s = BlockedAddressSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        s.save(created_by=request.user)
        return Response(s.data, status=201)


class BlockedAddressDetailView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = MANAGE_PERM

    def delete(self, request, addr_id):
        BlockedAddress.objects.filter(id=addr_id).delete()
        return Response(status=204)


# ---------------- AUDIT ----------------
class DeliveryCheckLogListView(APIView):
    permission_classes = [IsAuthenticated, HasPermCode]
    required_permission = MANAGE_PERM

    def get(self, request):
        qs = DeliveryCheckLog.objects.all()[:200]
        return Response(DeliveryCheckLogSerializer(qs, many=True).data)
class PublicActiveZonesView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        zones = DeliveryZone.objects.filter(is_active=True, is_exclusion=False)
        
        data = []
        for z in zones:
            # Fix the station keys to match what React expects
            formatted_stations = []
            if z.stations:
                for st in z.stations:
                    # Handle both 'lat'/'lng' and 'latitude'/'longitude' just in case
                    lat = st.get("lat") or st.get("latitude")
                    lng = st.get("lng") or st.get("longitude")
                    if lat is not None and lng is not None:
                        formatted_stations.append({
                            "name": st.get("name", "Unnamed Station"),
                            "latitude": float(lat),
                            "longitude": float(lng)
                        })

            data.append({
                "name": z.name, 
                "fee": z.delivery_fee,
                "geometry": z.geometry,
                "stations": formatted_stations  # <-- INCLUDE THIS
            })
            
        return Response(data)