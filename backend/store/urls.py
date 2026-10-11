from django.urls import path
from . import views

urlpatterns = [
    # ---- public read ----
    path("categories/", views.CategoryListView.as_view()),
    path("products/", views.ProductListView.as_view()),

    # ---- write (specific first) ----
    path("categories/create/", views.CategoryCreateView.as_view()),
    path("categories/<uuid:pk>/", views.CategoryDetailView.as_view()),

    path("products/create/", views.ProductCreateView.as_view()),
    path("products/manage/<uuid:pk>/images/<int:image_id>/", views.ProductImageDeleteView.as_view()),
    path("products/manage/<uuid:pk>/images/", views.ProductImageUploadView.as_view()),
    path("products/manage/<uuid:pk>/", views.ProductWriteDetailView.as_view()),

    path("inventory/", views.InventoryListView.as_view()),
    path("inventory/<uuid:pk>/", views.InventoryUpdateView.as_view()),

    # ---- public detail (catch-all slug last) ----
    path("products/<slug:slug>/reviews/", views.ReviewCreateView.as_view()),
    path("products/<slug:slug>/", views.ProductDetailView.as_view()),
    
    # cart
    path("cart/", views.CartView.as_view()),
    path("cart/add/", views.CartItemAddView.as_view()),
    path("cart/item/<uuid:item_id>/", views.CartItemUpdateView.as_view()),

    # orders (customer)
    path("orders/create/", views.OrderCreateView.as_view()),
    path("orders/my/", views.MyOrdersView.as_view()),
    path("orders/<uuid:pk>/", views.OrderDetailView.as_view()),
    path("orders/<uuid:pk>/cancel/", views.OrderCancelView.as_view()),
    path("orders/<uuid:pk>/refund/", views.OrderRefundRequestView.as_view()),

    # chapa verify
    path("payments/verify/", views.ChapaVerifyView.as_view()),
    # order manager
    path("manage/orders/", views.AdminOrderListView.as_view()),
    path("manage/orders/<uuid:pk>/status/", views.AdminOrderUpdateStatusView.as_view()),

    path("manage/refunds/", views.AdminRefundListView.as_view()),
    path("manage/refunds/<uuid:pk>/review/", views.AdminRefundReviewView.as_view()),

    path("manage/shipping/review/", views.AdminShippingReviewView.as_view()),
    path("manage/shipping/ensure/", views.AdminShippingEnsureView.as_view()),
    path("manage/shipping/ensure/<uuid:pk>/deliver/", views.AdminShippingEnsureView.as_view()),
    path("orders/<uuid:pk>/refund/", views.OrderRefundRequestView.as_view()),

    path("orders/<uuid:pk>/confirm-delivery/", views.OrderConfirmDeliveryView.as_view()),
]