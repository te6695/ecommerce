from rest_framework import serializers
from .models import DeliveryZone, BlockedAddress, DeliveryCheckLog

class DeliveryZoneSerializer(serializers.ModelSerializer):
    class Meta:
        model = DeliveryZone
        fields = "__all__"
        read_only_fields = ["created_by", "min_lat", "max_lat", "min_lng", "max_lng"]

    def validate_geometry(self, value):
        if not isinstance(value, dict) or "type" not in value:
            raise serializers.ValidationError("Invalid GeoJSON format.")
        if value["type"] not in ["Polygon", "MultiPolygon"]:
             raise serializers.ValidationError("Must be a Polygon GeoJSON.")
        return value

        # If Leaflet sends a Feature wrapper instead of raw Polygon
        if isinstance(value, dict) and value.get("type") == "Feature":
            value = value.get("geometry", {})

        if not isinstance(value, dict) or "type" not in value:
            raise serializers.ValidationError(f"Invalid GeoJSON format. Got type: {type(value)}")
            
        if value["type"] not in ["Polygon", "MultiPolygon"]:
             raise serializers.ValidationError(f"Must be a Polygon. Got: {value['type']}")
             
        if "coordinates" not in value or not value["coordinates"]:
            raise serializers.ValidationError("Missing coordinates array.")

        # IMPORTANT: Return the clean value so Django saves the parsed dict, not the string
        return value

class BlockedAddressSerializer(serializers.ModelSerializer):
    class Meta:
        model = BlockedAddress
        fields = [
            "id", "label", "latitude", "longitude", "radius_meters",
            "reason", "is_active", "created_at",
        ]
        read_only_fields = ["id", "created_at"]


class DeliverabilityQuerySerializer(serializers.Serializer):
    latitude = serializers.FloatField(required=False)
    longitude = serializers.FloatField(required=False)
    address = serializers.CharField(required=False, allow_blank=True)

    def validate(self, data):
        if data.get("address"):
            return data
        if data.get("latitude") is None or data.get("longitude") is None:
            raise serializers.ValidationError(
                "Provide either address or both latitude & longitude."
            )
        return data


class DeliveryCheckLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = DeliveryCheckLog
        fields = "__all__"