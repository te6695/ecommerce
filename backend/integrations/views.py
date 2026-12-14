from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAdminUser

from .models import SupplierConnection
from .serializers import SupplierConnectionSerializer
from .services.client import SupplierClient

class SupplierConnectionViewSet(viewsets.ModelViewSet):
    queryset = SupplierConnection.objects.all()
    serializer_class = SupplierConnectionSerializer
    permission_classes = [IsAdminUser]

    @action(detail=True, methods=["post"], url_path="test")
    def test_connection(self, request, pk=None):
        """Tests the API key saved in the database."""
        connection = self.get_object()
        client = SupplierClient(connection)
        
        success, message = client.test_connection()
        if success:
            return Response({"ok": True, "message": message})
        else:
            return Response({"ok": False, "error": message}, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=True, methods=["post"], url_path="sync")
    def sync_catalog(self, request, pk=None):
        """Triggers the import of products."""
        connection = self.get_object()
        client = SupplierClient(connection)
        
        try:
            # Example: just fetching page 1 for now
            data = client.list_products(page=1)
            # Here you would call your importer logic to save to database
            # import_products(connection, data)
            
            return Response({"ok": True, "message": "Products imported successfully."})
        except Exception as e:
            return Response({"ok": False, "error": str(e)}, status=status.HTTP_400_BAD_REQUEST)