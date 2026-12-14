from rest_framework import serializers

from .models import SupplierConnection, SupplierSyncLog


class SupplierConnectionSerializer(serializers.ModelSerializer):
    api_key = serializers.CharField(write_only=True, required=False, allow_blank=True)
    has_api_key = serializers.SerializerMethodField()

    class Meta:
        model = SupplierConnection
        fields = [
            "id", "name", "base_url", "api_key", "has_api_key",
            "api_key_prefix", "default_markup_percent", "currency",
            "is_active", "last_synced_at", "created_at", "updated_at",
        ]
        read_only_fields = ["last_synced_at", "created_at", "updated_at"]

    def get_has_api_key(self, obj):
        return bool(obj.api_key)

    def update(self, instance, validated_data):
        if not validated_data.get("api_key"):
            validated_data.pop("api_key", None)
        return super().update(instance, validated_data)


class SupplierSyncLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = SupplierSyncLog
        fields = "__all__"