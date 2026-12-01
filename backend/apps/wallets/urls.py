from django.urls import path

from .views import (
    AdminWalletAdjustmentView,
    AdminWalletDetailView,
    AdminWalletListView,
    CustomerWalletTransactionsView,
    CustomerWalletView,
    RefundProcessView,
    WalletPaymentView,
    WalletDepositCreateView,
    WalletDepositVerifyView,
)


urlpatterns = [
    path('me/', CustomerWalletView.as_view(), name='wallet-me'),
    path('transactions/', CustomerWalletTransactionsView.as_view(), name='wallet-transactions'),
    path('pay/<int:pk>/', WalletPaymentView.as_view(), name='wallet-pay'),
    path('deposit/create/', WalletDepositCreateView.as_view(), name='wallet-deposit-create'),
    path('deposit/verify/', WalletDepositVerifyView.as_view(), name='wallet-deposit-verify'),
    path('admin/', AdminWalletListView.as_view(), name='admin-wallet-list'),
    path('admin/<int:pk>/', AdminWalletDetailView.as_view(), name='admin-wallet-detail'),
    path('admin/<int:pk>/adjust/', AdminWalletAdjustmentView.as_view(), name='admin-wallet-adjust'),
    path('refund/<int:pk>/', RefundProcessView.as_view(), name='wallet-refund'),
]
