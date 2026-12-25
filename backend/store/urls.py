from django.urls import path
from . import views
from . import supplier_views
from . import ai_views
urlpatterns = [
    # ── public read ──────────────────────────────────────────
    path("categories/", views.CategoryListView.as_view()),
    path("products/", views.ProductListView.as_view()),
    path("products/search-by-image/", views.SearchByImageAPIView.as_view(), name="search-by-image"),

    # ── Ads & Discounts ──────────────────────────────────────
    path("ads/active/", views.ActiveAdvertisementListView.as_view(), name="ads-active"),
    path("ads/", views.AdminAdvertisementListCreateView.as_view(), name="admin-ads"),
    path("ads/<str:pk>/", views.AdminAdvertisementDetailView.as_view(), name="admin-ad-detail"),
    path("discounts/active/", views.ActiveTimeDiscountListView.as_view(), name="discounts-active"),
    path("discounts/", views.AdminTimeDiscountListCreateView.as_view(), name="admin-discounts"),
    path("discounts/<str:pk>/", views.AdminTimeDiscountDetailView.as_view(), name="admin-discount-detail"),

    # ── admin: categories (write) ────────────────────────────
    path("categories/create/", views.CategoryCreateView.as_view()),
    path("categories/<uuid:pk>/", views.CategoryDetailView.as_view()),

    # ── admin: products (write) ──────────────────────────────
    path("products/create/", views.ProductCreateView.as_view()),
    path("products/manage/<uuid:pk>/", views.ProductWriteDetailView.as_view()),
    path("products/manage/<uuid:pk>/images/", views.ProductImageUploadView.as_view()),
    path("products/manage/<uuid:pk>/images/<uuid:image_id>/", views.ProductImageUpdateView.as_view()),
    path("products/manage/<uuid:pk>/media/", views.ProductMediaUploadView.as_view()),
    path("products/manage/<uuid:pk>/media/<uuid:media_id>/", views.ProductMediaDeleteView.as_view()),

    # ── admin: inventory ─────────────────────────────────────
    path("inventory/", views.InventoryListView.as_view()),
    path("inventory/<uuid:pk>/", views.InventoryUpdateView.as_view()),

    # ── reviews ──────────────────────────────────────────────
    path("products/<slug:slug>/reviews/", views.ReviewCreateView.as_view()),

    # ── public product detail ────────────────────────────────
    path("products/<slug:slug>/", views.ProductDetailView.as_view()),

    # ── cart ─────────────────────────────────────────────────
    path("cart/", views.CartView.as_view()),
    path("cart/add/", views.CartItemAddView.as_view()),
    path("cart/item/<uuid:pk>/", views.CartItemUpdateView.as_view()),

    # ── customer: orders ─────────────────────────────────────
    path("orders/create/", views.OrderCreateView.as_view()),
    path("orders/my/", views.MyOrdersView.as_view()),
    path("orders/<uuid:pk>/", views.OrderDetailView.as_view()),
    path("orders/<uuid:pk>/refund/", views.OrderRefundRequestView.as_view()),
    path("orders/<uuid:pk>/confirm-delivery/", views.OrderConfirmDeliveryView.as_view()),
    path("orders/by-user/", views.OrdersByUserView.as_view()),

    # ── payments ─────────────────────────────────────────────
    path("payments/verify/", views.ChapaVerifyView.as_view()),

    # ── order manager ────────────────────────────────────────
    path("manage/orders/", views.AdminOrderListView.as_view()),
    path("manage/orders/<uuid:pk>/status/", views.AdminOrderUpdateStatusView.as_view()),
    path("manage/shipping/review/", views.AdminShippingReviewView.as_view()),
    path("manage/refunds/", views.AdminRefundListView.as_view()),
    path("manage/refunds/<uuid:pk>/review/", views.AdminRefundReviewView.as_view()),

    # ── chat ─────────────────────────────────────────────────
    path("refunds/<uuid:refund_id>/chat/", views.RefundChatView.as_view()),
    path("refunds/<uuid:refund_id>/chat/close/", views.RefundChatCloseView.as_view()),
    path("refunds/<uuid:refund_id>/chat/reopen/", views.RefundChatReopenView.as_view()),
    path("manage/chats/", views.ManagerChatQueueView.as_view()),
    path("manage/chats/<uuid:thread_id>/", views.ManagerChatDetailView.as_view()),
    path("refunds/<uuid:refund_id>/confirm-receipt/", views.CustomerConfirmRefundView.as_view()),
    path("chats/unread-count/", views.CustomerChatUnreadCountView.as_view()),
    path("manage/chats/unread-count/", views.ManagerChatUnreadCountView.as_view()),

    # ── AI / recommendation ──────────────────────────────────
    path("recommendations/", views.RecommendationProxyView.as_view()),
    path("ai/user-data/", views.AIUserDataView.as_view()),
    path("dashboard/stats/", views.DashboardStatsView.as_view(), name="dashboard-stats"),

    # ── Fulfillment ──────────────────────────────────────────
    path("manage/orders/<uuid:pk>/pack/", views.StorePackOrderView.as_view()),
    path("manage/orders/scan/", views.ShipperScanOrderView.as_view()),
    path("orders/verify-delivery-scan/", views.CustomerVerifyDeliveryScanView.as_view()),
    path("manage/orders/refund-scan/", views.RefundScanProcessView.as_view()),

        # ── Supplier views ───────────────────────────────────────
    path("supplier/connection/", supplier_views.SupplierConnectionView.as_view(), name="supplier-connection"),
    path("supplier/categories/", supplier_views.SupplierCategoryView.as_view(), name="supplier-categories"),
    path("supplier/catalog/", supplier_views.SupplierCatalogView.as_view(), name="supplier-catalog"),
    path("supplier/catalog/<str:product_id>/", supplier_views.SupplierProductDetailView.as_view(), name="supplier-product-detail"),
    path("supplier/cart/", supplier_views.SupplierCartView.as_view(), name="supplier-cart"),
    path("supplier/cart/items/<int:item_id>/", supplier_views.SupplierCartItemView.as_view(), name="supplier-cart-item"),
    path("supplier/checkout/", supplier_views.SupplierCheckoutView.as_view(), name="supplier-checkout"),

    # Orders — static + specific routes MUST come before the <str:order_id> catch-all
    path("supplier/orders/", supplier_views.SupplierOrderListView.as_view(), name="supplier-orders"),
    path("supplier/orders/cleanup/", supplier_views.SupplierOrderCleanupView.as_view(), name="supplier-orders-cleanup"),
    path("supplier/orders/<str:order_id>/delete/", supplier_views.SupplierOrderDeleteView.as_view(), name="supplier-order-delete"),
    path("supplier/orders/<str:order_id>/payment/initialize/", supplier_views.SupplierOrderPaymentInitializeView.as_view(), name="supplier-order-payment-initialize"),
    path("supplier/orders/<str:order_id>/payment/verify/", supplier_views.SupplierOrderPaymentVerifyView.as_view(), name="supplier-order-payment-verify"),
    path("supplier/orders/<str:order_id>/receive/", supplier_views.SupplierGoodsReceiptView.as_view(), name="supplier-goods-receive"),
    path("supplier/orders/<str:order_id>/publish/", supplier_views.SupplierOrderPublishView.as_view(), name="supplier-order-publish"),
    path("supplier/orders/<str:order_id>/", supplier_views.SupplierOrderDetailView.as_view(), name="supplier-order-detail"),

    # Supplier delivery QR proxy
    path(
        "supplier/delivery-qr/preview/",
        supplier_views.SupplierDeliveryQRPreviewView.as_view(),
        name="supplier-delivery-qr-preview",
    ),
    path(
        "supplier/delivery-qr/confirm/",
        supplier_views.SupplierDeliveryQRConfirmView.as_view(),
        name="supplier-delivery-qr-confirm",
    ),
    path(
        "ai/sales-history/",
        ai_views.ai_sales_history,
        name="ai-sales-history"
    ),
    path(
    "ai/inventory-data/",
    ai_views.ai_inventory_data,
    name="ai-inventory-data"
),
]