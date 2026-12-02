import uuid
from django.db import models 
from django.utils import timezone
from django.conf import settings


class DeliveryZone(models.Model):
    """
    A polygon service area. Orders whose shipping coordinate falls inside
    an ACTIVE zone are deliverable. Zones can be layered:
      - priority: higher wins when overlapping
      - is_exclusion: a hole / blacklisted area (e.g. conflict zone)
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=150)
    city = models.CharField(max_length=100, blank=True)
    region = models.CharField(max_length=100, blank=True)

    # GeoJSON polygon: {"type":"Polygon","coordinates":[[[lng,lat],...]]}
    geometry = models.JSONField(
        help_text="GeoJSON Polygon or MultiPolygon"
    )
    station_name = models.CharField(max_length=150, blank=True, help_text="e.g. Bole Medhanialem Supermarket")
    station_latitude = models.FloatField(null=True, blank=True)
    station_longitude = models.FloatField(null=True, blank=True)
    # Quick bounding-box cache for fast pre-filtering in DB
    min_lat = models.FloatField(null=True, blank=True)
    max_lat = models.FloatField(null=True, blank=True)
    min_lng = models.FloatField(null=True, blank=True)
    max_lng = models.FloatField(null=True, blank=True)

    priority = models.IntegerField(default=0)
    is_exclusion = models.BooleanField(
        default=False,
        help_text="If true, this zone blocks delivery (e.g. unsafe area)."
    )
    is_active = models.BooleanField(default=True)

    delivery_fee = models.DecimalField(
        max_digits=10, decimal_places=2, default=0
    )
    estimated_days = models.PositiveSmallIntegerField(default=3)

    created_by = models.ForeignKey(
        "accounts.User", on_delete=models.SET_NULL,
        null=True, blank=True, related_name="created_zones"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-priority", "name"]
        indexes = [
            models.Index(fields=["is_active", "priority"]),
            models.Index(fields=["min_lat", "max_lat", "min_lng", "max_lng"]),
        ]

    def __str__(self):
        return f"{self.name} ({'EXCLUDE' if self.is_exclusion else 'ALLOW'})"

    def save(self, *args, **kwargs):
        self._cache_bbox()
        super().save(*args, **kwargs)

    def _cache_bbox(self):
        coords = _extract_coords(self.geometry)
        if coords:
            lats = [c[1] for c in coords]
            lngs = [c[0] for c in coords]
            self.min_lat, self.max_lat = min(lats), max(lats)
            self.min_lng, self.max_lng = min(lngs), max(lngs)


def _extract_coords(geometry):
    """Flatten any Polygon/MultiPolygon into a list of [lng,lat]."""
    if not geometry:
        return []
    t = geometry.get("type")
    if t == "Polygon":
        rings = geometry.get("coordinates", [])
        return [pt for ring in rings for pt in ring]
    if t == "MultiPolygon":
        return [
            pt
            for poly in geometry.get("coordinates", [])
            for ring in poly
            for pt in ring
        ]
    return []


class BlockedAddress(models.Model):
    """
    Pinpoint blacklist: one specific address/area that is NOT deliverable
    even if inside an allowed zone (e.g. a compound, a street).
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    label = models.CharField(max_length=200)
    latitude = models.FloatField()
    longitude = models.FloatField()
    radius_meters = models.PositiveIntegerField(default=200)
    reason = models.CharField(max_length=255, blank=True)
    is_active = models.BooleanField(default=True)

    created_by = models.ForeignKey(
        "accounts.User", on_delete=models.SET_NULL,
        null=True, blank=True, related_name="blocked_addresses"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"BLOCKED: {self.label}"


class DeliveryCheckLog(models.Model):
    """Audit trail for every deliverability check (useful for disputes)."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    order = models.ForeignKey(
        "store.Order", on_delete=models.SET_NULL,
        null=True, blank=True, related_name="delivery_checks"
    )
    user = models.ForeignKey(
        "accounts.User", on_delete=models.SET_NULL,
        null=True, blank=True
    )
    address = models.TextField(blank=True)
    latitude = models.FloatField(null=True, blank=True)
    longitude = models.FloatField(null=True, blank=True)
    is_deliverable = models.BooleanField()
    matched_zone = models.ForeignKey(
        DeliveryZone, on_delete=models.SET_NULL,
        null=True, blank=True
    )
    reason = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]