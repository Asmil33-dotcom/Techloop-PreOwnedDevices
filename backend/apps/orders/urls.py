from django.urls import path

from .analytics_views import ProductSalesAnalyticsView
from .views import (
    CheckoutView,
    AdminOrderDetailView,
    AdminOrderListView,
    AdminReturnsListView,
    AdminReturnActionView,
    CustomerReturnsListView,
    OrderDetailView,
    OrderListView,
    VerifyRazorpayPaymentView,
    RetryPaymentView,
    MarkPaymentFailedView,
    OrderCancelView,
    OrderReturnView,
)

urlpatterns = [
    path('checkout/', CheckoutView.as_view(), name='order-checkout'),
    path('admin/returns/', AdminReturnsListView.as_view(), name='admin-returns-list'),
    path('admin/returns/<int:pk>/action/', AdminReturnActionView.as_view(), name='admin-return-action'),
    path('admin/', AdminOrderListView.as_view(), name='admin-order-list'),
    path('admin/<int:pk>/', AdminOrderDetailView.as_view(), name='admin-order-detail'),
    path('returns/', CustomerReturnsListView.as_view(), name='customer-returns-list'),
    path('', OrderListView.as_view(), name='order-list'),
    path('<int:pk>/', OrderDetailView.as_view(), name='order-detail'),
    path('<int:pk>/cancel/', OrderCancelView.as_view(), name='order-cancel'),
    path('<int:pk>/return/', OrderReturnView.as_view(), name='order-return'),
    path(
        '<int:pk>/verify-payment/',
        VerifyRazorpayPaymentView.as_view(),
        name='order-verify-payment'
    ),
    path(
        '<int:pk>/retry-payment/',
        RetryPaymentView.as_view(),
        name='order-retry-payment'
    ),
    path(
        '<int:pk>/payment-failed/',
        MarkPaymentFailedView.as_view(),
        name='order-payment-failed'
    ),
    path('analytics/product-sales/', ProductSalesAnalyticsView.as_view(), name='product-sales-analytics'),
]
