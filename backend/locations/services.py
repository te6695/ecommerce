"""
Deliverability engine.

Strategy for best performance:
  1. DB bounding-box pre-filter (fast, indexed) — eliminates 99% of zones
  2. Point-in-polygon (ray-casting) on the remaining candidates in Python
  3. Exclusion zones & blocked addresses override allow zones
  4. Result cached in Redis for 5 minutes per rounded coordinate

Geocoding:
  - Uses OSM Nominatim by default (free, no key).
  - Swap to Google Maps API by setting GOOGLE_MAPS_API_KEY.
"""
import hashlib
import math
import logging
import requests
from decimal import Decimal

from django.conf import settings
from django.core.cache import cache
from django.utils import timezone

from .models import DeliveryZone, BlockedAddress, DeliveryCheckLog

logger = logging.getLogger(__name__)

CACHE_TTL = 300  # 5 minutes
EARTH_RADIUS_M = 6_371_000


# ------------------------------------------------------------
# Geocoding
# ------------------------------------------------------------
def geocode_address(address: str):
    """
    Convert a free-form address to (lat, lng) or (None, None).
    Cached for 24h since addresses rarely move.
    """
    if not address:
        return None, None

    key = f"geo:{hashlib.md5(address.lower().strip().encode()).hexdigest()}"
    cached = cache.get(key)
    if cached is not None:
        return cached

    lat, lng = None, None

    # --- Google Maps (preferred if key set) ---
    api_key = getattr(settings, "GOOGLE_MAPS_API_KEY", "")
    if api_key:
        try:
            r = requests.get(
                "https://maps.googleapis.com/maps/api/geocode/json",
                params={"address": address, "key": api_key},
                timeout=6,
            )
            data = r.json()
            if data.get("results"):
                loc = data["results"][0]["geometry"]["location"]
                lat, lng = loc["lat"], loc["lng"]
        except requests.RequestException as e:
            logger.warning(f"[geocode] Google failed: {e}")

    # --- Nominatim fallback ---
    if lat is None:
        try:
            r = requests.get(
                "https://nominatim.openstreetmap.org/search",
                params={"q": address, "format": "json", "limit": 1},
                headers={"User-Agent": "StoreDeliveryBot/1.0"},
                timeout=6,
            )
            data = r.json()
            if data:
                lat, lng = float(data[0]["lat"]), float(data[0]["lon"])
        except (requests.RequestException, ValueError) as e:
            logger.warning(f"[geocode] Nominatim failed: {e}")

    cache.set(key, (lat, lng), 60 * 60 * 24)
    return lat, lng


# ------------------------------------------------------------
# Geometry primitives (pure Python — no GeoDjango required)
# ------------------------------------------------------------
def _point_in_ring(lat, lng, ring):
    """Ray-casting algorithm. ring: list of [lng, lat]."""
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]  # lng, lat
        xj, yj = ring[j][0], ring[j][1]
        if ((yi > lat) != (yj > lat)) and (
            lng < (xj - xi) * (lat - yi) / (yj - yi + 1e-12) + xi
        ):
            inside = not inside
        j = i
    return inside


def _point_in_polygon(lat, lng, geometry):
    """Handles holes (first ring outer, rest are holes)."""
    t = geometry.get("type")
    if t == "Polygon":
        rings = geometry["coordinates"]
        if not rings:
            return False
        if not _point_in_ring(lat, lng, rings[0]):
            return False
        for hole in rings[1:]:
            if _point_in_ring(lat, lng, hole):
                return False
        return True
    if t == "MultiPolygon":
        return any(
            _point_in_polygon(lat, lng, {"type": "Polygon", "coordinates": poly})
            for poly in geometry["coordinates"]
        )
    return False


def _haversine_m(lat1, lng1, lat2, lng2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = (math.sin(dp / 2) ** 2
         + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2)
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(a))


# ------------------------------------------------------------
# Core deliverability check
# ------------------------------------------------------------
class DeliverabilityResult:
    def __init__(self, deliverable, zone=None, reason="", fee=None, days=None):
        self.deliverable = deliverable
        self.zone = zone
        self.reason = reason
        self.fee = fee or Decimal("0.00")
        self.days = days

    def as_dict(self):
        return {
            "deliverable": self.deliverable,
            "zone": self.zone.name if self.zone else None,
            "zone_id": str(self.zone.id) if self.zone else None,
            "reason": self.reason,
            "delivery_fee": str(self.fee),
            "estimated_days": self.days,
        }


def check_deliverability(
    *,
    latitude=None,
    longitude=None,
    address=None,
    user=None,
    order=None,
    log=True,
):
    """
    Returns DeliverabilityResult. Pass either (lat,lng) OR address
    (will be geocoded). Callers should pass lat/lng when possible.
    """
    # 1. Resolve coordinates
    if (latitude is None or longitude is None) and address:
        latitude, longitude = geocode_address(address)

    if latitude is None or longitude is None:
        res = DeliverabilityResult(
            False, reason="Could not resolve address to coordinates."
        )
        _log(res, address, latitude, longitude, user, order) if log else None
        return res

    # 2. Cache key (round to ~11m grid to boost hit rate)
    rlat, rlng = round(latitude, 4), round(longitude, 4)
    ckey = f"deliverable:{rlat}:{rlng}"
    cached = cache.get(ckey)
    if cached is not None:
        return _hydrate(cached)

    # 3. Pinpoint blacklist (fastest reject)
    for b in BlockedAddress.objects.filter(is_active=True):
        if _haversine_m(latitude, longitude, b.latitude, b.longitude) <= b.radius_meters:
            res = DeliverabilityResult(
                False, reason=f"Address is within blocked area: {b.label}"
            )
            cache.set(ckey, res.as_dict(), CACHE_TTL)
            if log:
                _log(res, address, latitude, longitude, user, order)
            return res

    # 4. Bounding-box pre-filter + ordered by priority (highest first)
    candidates = (
        DeliveryZone.objects
        .filter(
            is_active=True,
            min_lat__lte=latitude, max_lat__gte=latitude,
            min_lng__lte=longitude, max_lng__gte=longitude,
        )
        .order_by("-priority")
    )

    matched_allow = None
    for zone in candidates:
        if _point_in_polygon(latitude, longitude, zone.geometry):
            if zone.is_exclusion:
                # Highest-priority exclusion wins immediately
                res = DeliverabilityResult(
                    False, zone=zone,
                    reason=f"Location falls in exclusion zone: {zone.name}",
                )
                cache.set(ckey, res.as_dict(), CACHE_TTL)
                if log:
                    _log(res, address, latitude, longitude, user, order)
                return res
            if matched_allow is None:
                matched_allow = zone

    if matched_allow is None:
        res = DeliverabilityResult(
            False, reason="Location is outside all active delivery zones."
        )
    else:
        res = DeliverabilityResult(
            True, zone=matched_allow,
            fee=matched_allow.delivery_fee,
            days=matched_allow.estimated_days,
        )

    cache.set(ckey, res.as_dict(), CACHE_TTL)
    if log:
        _log(res, address, latitude, longitude, user, order)
    return res


def _hydrate(d):
    zone = None
    if d.get("zone_id"):
        zone = DeliveryZone.objects.filter(id=d["zone_id"]).first()
    return DeliverabilityResult(
        d["deliverable"], zone, d["reason"],
        Decimal(d["delivery_fee"]), d["estimated_days"]
    )


def _log(res, address, lat, lng, user, order):
    try:
        DeliveryCheckLog.objects.create(
            order=order, user=user, address=address or "",
            latitude=lat, longitude=lng,
            is_deliverable=res.deliverable,
            matched_zone=res.zone, reason=res.reason,
        )
    except Exception as e:
        logger.exception(f"[delivery] log failed: {e}")