from decimal import Decimal
from unittest.mock import patch
from django.test import TestCase
from rest_framework.test import APIRequestFactory, force_authenticate

from apps.accounts.models import User
from apps.addresses.models import Address
from apps.orders.models import Order
from apps.wallets.models import Wallet, WalletTransaction
from apps.wallets.models import WalletDeposit
from apps.wallets.services import adjust_wallet, credit_refund, pay_with_wallet
from apps.wallets.views import (
    AdminWalletAdjustmentView,
    CustomerWalletView,
    WalletDepositCreateView,
    WalletDepositVerifyView,
)


class WalletTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='wallet-customer',
            email='wallet-customer@example.com',
            password='Password123!',
            role='customer',
        )
        self.other = User.objects.create_user(
            username='other-customer',
            email='other-customer@example.com',
            password='Password123!',
            role='customer',
        )
        self.admin = User.objects.create_superuser(
            username='wallet-admin',
            email='wallet-admin@example.com',
            password='Password123!',
            role='admin',
        )
        self.address = Address.objects.create(
            user=self.user,
            full_name='Wallet Customer',
            phone='9876543210',
            address_line1='123 Test Road',
            city='Test City',
            state='Test State',
            pincode='123456',
        )
        self.order = Order.objects.create(
            user=self.user,
            address=self.address,
            total_amount=Decimal('500.00'),
            payment_status='paid',
            status='confirmed',
            payment_method='wallet',
        )
        self.factory = APIRequestFactory()

    def test_customer_wallet_is_created_with_zero_balance(self):
        wallet = Wallet.objects.get(user=self.user)
        self.assertEqual(wallet.available_balance, Decimal('0.00'))

    def test_wallet_credit_debit_and_manual_adjustment(self):
        adjust_wallet(self.user, '100.00', 'credit', 'Test credit')
        adjust_wallet(self.user, '40.00', 'debit', 'Test debit')
        wallet = Wallet.objects.get(user=self.user)
        self.assertEqual(wallet.available_balance, Decimal('60.00'))
        self.assertEqual(wallet.transactions.count(), 2)

    def test_wallet_rejects_insufficient_balance(self):
        with self.assertRaises(Exception):
            adjust_wallet(self.user, '100.00', 'debit', 'Too much')

    def test_wallet_purchase_rejects_insufficient_balance(self):
        with self.assertRaises(Exception):
            pay_with_wallet(self.order)

    def test_cancellation_refund_creates_wallet_credit_once(self):
        refund, created = credit_refund(
            self.order,
            'cancellation',
            self.order.total_amount,
            'Customer cancelled',
        )
        self.assertTrue(created)
        wallet = Wallet.objects.get(user=self.user)
        self.assertEqual(wallet.available_balance, Decimal('500.00'))

        with self.assertRaises(Exception):
            credit_refund(
                self.order,
                'cancellation',
                self.order.total_amount,
                'Duplicate',
            )

    def test_return_refund_creates_wallet_credit_once(self):
        refund, created = credit_refund(
            self.order,
            'return',
            self.order.total_amount,
            'Verified return',
        )
        self.assertTrue(created)
        wallet = Wallet.objects.get(user=self.user)
        self.assertEqual(wallet.available_balance, Decimal('500.00'))
        self.assertEqual(
            wallet.transactions.filter(transaction_type='refund').count(),
            1,
        )

    def test_customer_cannot_access_another_wallet(self):
        request = self.factory.get('/api/wallets/me/')
        force_authenticate(request, user=self.other)
        response = CustomerWalletView.as_view()(request)
        wallet = Wallet.objects.get(user=self.other)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['id'], wallet.id)

    def test_admin_manual_adjustment_requires_reason(self):
        wallet = Wallet.objects.get(user=self.user)
        request = self.factory.post(
            f'/api/wallets/admin/{wallet.pk}/adjust/',
            {'action': 'credit', 'amount': '25.00', 'reason': ''},
            format='json',
        )
        force_authenticate(request, user=self.admin)
        response = AdminWalletAdjustmentView.as_view()(request, pk=wallet.pk)
        self.assertEqual(response.status_code, 400)

    def test_admin_manual_credit_adjustment(self):
        wallet = Wallet.objects.get(user=self.user)
        request = self.factory.post(
            f'/api/wallets/admin/{wallet.pk}/adjust/',
            {'action': 'credit', 'amount': '25.50', 'reason': 'Promotional credit'},
            format='json',
        )
        force_authenticate(request, user=self.admin)
        response = AdminWalletAdjustmentView.as_view()(request, pk=wallet.pk)
        self.assertEqual(response.status_code, 201)
        wallet.refresh_from_db()
        self.assertEqual(wallet.available_balance, Decimal('25.50'))

    def test_deposit_rejects_amount_below_minimum(self):
        request = self.factory.post(
            '/api/wallets/deposit/create/',
            {'amount': '0.50'},
            format='json',
        )
        force_authenticate(request, user=self.user)
        response = WalletDepositCreateView.as_view()(request)
        self.assertEqual(response.status_code, 400)

    @patch('apps.wallets.views.requests.post')
    def test_deposit_accepts_maximum_amount(self, mock_post):
        mock_post.return_value.status_code = 201
        mock_post.return_value.json.return_value = {'id': 'deposit_order_max'}
        request = self.factory.post(
            '/api/wallets/deposit/create/',
            {'amount': '200000'},
            format='json',
        )
        force_authenticate(request, user=self.user)

        with self.settings(RAZORPAY_KEY_ID='test_key', RAZORPAY_KEY_SECRET='test_secret'):
            response = WalletDepositCreateView.as_view()(request)

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['amount'], 20000000)
        self.assertEqual(mock_post.call_args.kwargs['json']['amount'], 20000000)

    def test_deposit_rejects_amount_above_new_maximum(self):
        request = self.factory.post(
            '/api/wallets/deposit/create/',
            {'amount': '200000.01'},
            format='json',
        )
        force_authenticate(request, user=self.user)
        response = WalletDepositCreateView.as_view()(request)

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.data['detail'],
            'Maximum wallet deposit is ₹2,00,000.',
        )

    def test_verified_deposit_credits_wallet_once(self):
        wallet = Wallet.objects.get(user=self.user)
        deposit = WalletDeposit.objects.create(
            wallet=wallet,
            amount=Decimal('1000.00'),
            razorpay_order_id='deposit_order_test',
        )

        request = self.factory.post(
            '/api/wallets/deposit/verify/',
            {
                'razorpay_order_id': 'deposit_order_test',
                'razorpay_payment_id': 'deposit_payment_test',
                'razorpay_signature': 'invalid-signature',
            },
            format='json',
        )
        force_authenticate(request, user=self.user)

        with self.settings(RAZORPAY_KEY_SECRET='test_secret'):
            response = WalletDepositVerifyView.as_view()(request)
        self.assertEqual(response.status_code, 400)
        wallet.refresh_from_db()
        self.assertEqual(wallet.available_balance, Decimal('0.00'))
