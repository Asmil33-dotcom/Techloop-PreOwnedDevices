from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import patch

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIRequestFactory, force_authenticate

from apps.accounts.models import User
from apps.addresses.models import Address
from apps.cart.models import Cart, CartItem
from apps.products.models import Category, Product
from .analytics_views import ProductSalesAnalyticsView
from .models import Order, OrderItem, OrderReturn, OrderCancellation
from .views import (
    mark_order_items_sold,
    release_order_items,
    AdminOrderDetailView,
    AdminOrderListView,
    AdminReturnsListView,
    AdminReturnActionView,
    CustomerReturnsListView,
    CheckoutView,
    OrderDetailView,
    OrderListView,
    MarkPaymentFailedView,
    OrderCancelView,
    OrderReturnView,
    VerifyRazorpayPaymentView,
)


class ProductSalesAnalyticsTests(TestCase):
    def setUp(self):
        self.factory = APIRequestFactory()
        self.admin = SimpleNamespace(is_authenticated=True, is_staff=True)

    def get_analytics(self, **query_params):
        request = self.factory.get('/api/orders/analytics/product-sales/', query_params)
        force_authenticate(request, user=self.admin)
        return ProductSalesAnalyticsView.as_view()(request)

    def test_selected_year_returns_all_months(self):
        response = self.get_analytics(year=2024)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data['months']), 12)
        self.assertEqual(response.data['months'][0]['label'], 'Jan')
        self.assertEqual(response.data['months'][-1]['label'], 'Dec')
        self.assertTrue(all(month['revenue'] == 0 for month in response.data['months']))
        self.assertIn('summary', response.data)
        self.assertIn('today', response.data['summary'])
        self.assertIn('month', response.data['summary'])
        self.assertIn('year', response.data['summary'])
        self.assertIn('total', response.data['summary'])

    def test_day_period_returns_daily_data(self):
        response = self.get_analytics(period='day', days=7)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data['data']), 7)
        self.assertEqual(response.data['period'], 'day')
        self.assertIn('summary', response.data)

    def test_year_period_returns_yearly_data(self):
        response = self.get_analytics(period='year')

        self.assertEqual(response.status_code, 200)
        self.assertGreaterEqual(len(response.data['data']), 1)
        self.assertEqual(response.data['period'], 'year')
        self.assertIn('summary', response.data)

    def test_invalid_year_returns_bad_request(self):
        response = self.get_analytics(year='not-a-year')

        self.assertEqual(response.status_code, 400)


class ProductPaymentConfirmationTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='order-customer',
            email='order-customer@example.com',
            password='test-password'
        )
        self.admin = User.objects.create_superuser(
            username='order-admin',
            email='order-admin@example.com',
            password='admin-password'
        )
        self.category = Category.objects.create(name='Test Category')
        self.product = Product.objects.create(
            category=self.category,
            name='Test Product',
            brand='TestBrand',
            model='M1',
            description='Test description',
            price='999.00',
            condition='excellent',
            status='active'
        )
        self.address = Address.objects.create(
            user=self.user,
            full_name='Customer Name',
            phone='9876543210',
            address_line1='123 Test St',
            city='Test City',
            state='Test State',
            pincode='123456'
        )
        self.cart = Cart.objects.create(user=self.user)
        self.cart_item = CartItem.objects.create(cart=self.cart, product=self.product)
        self.order = Order.objects.create(
            user=self.user,
            address=self.address,
            total_amount='999.00',
            payment_method='razorpay',
            payment_status='pending',
            status='pending',
            razorpay_order_id='order_test_123'
        )
        OrderItem.objects.create(
            order=self.order,
            product=self.product,
            price='999.00'
        )
        self.factory = APIRequestFactory()

    def test_failed_payment_marks_order_as_payment_failed(self):
        request = self.factory.post(
            f'/api/orders/{self.order.pk}/payment-failed/'
        )
        force_authenticate(request, user=self.user)

        response = MarkPaymentFailedView.as_view()(request, pk=self.order.pk)

        self.assertEqual(response.status_code, 200)
        self.order.refresh_from_db()
        self.assertEqual(self.order.payment_status, 'failed')
        self.assertEqual(self.order.status, 'payment_failed')

    def test_failed_payment_order_cannot_be_cancelled(self):
        self.order.payment_status = 'failed'
        self.order.status = 'payment_failed'
        self.order.save(update_fields=['payment_status', 'status'])
        request = self.factory.post(
            f'/api/orders/{self.order.pk}/cancel/',
            {'reason': 'Changed my mind'},
            format='json',
        )
        force_authenticate(request, user=self.user)

        response = OrderCancelView.as_view()(request, pk=self.order.pk)

        self.assertEqual(response.status_code, 400)

    def test_failed_payment_retry_is_available_when_item_remains_in_cart(self):
        self.order.payment_status = 'failed'
        self.order.status = 'payment_failed'
        self.order.save(update_fields=['payment_status', 'status'])

        from .serializers import OrderSerializer

        data = OrderSerializer(
            self.order,
            context={'request': SimpleNamespace(user=self.user)},
        ).data
        self.assertTrue(data['retry_available'])

    def test_failed_payment_retry_is_unavailable_without_cart_item(self):
        self.order.payment_status = 'failed'
        self.order.status = 'payment_failed'
        self.order.save(update_fields=['payment_status', 'status'])
        CartItem.objects.filter(cart__user=self.user).delete()

        from .serializers import OrderSerializer

        data = OrderSerializer(
            self.order,
            context={'request': SimpleNamespace(user=self.user)},
        ).data
        self.assertFalse(data['retry_available'])

    def test_mark_order_items_sold_sets_product_to_sold(self):
        self.assertEqual(self.product.status, 'active')
        mark_order_items_sold(self.order)
        self.product.refresh_from_db()
        self.assertEqual(self.product.status, 'sold')
        self.assertIsNone(self.product.reserved_until)
        self.assertIsNone(self.product.reserved_by)

    def test_release_order_items_sets_product_to_active(self):
        self.product.status = 'sold'
        self.product.save()

        release_order_items(self.order)
        self.product.refresh_from_db()
        self.assertEqual(self.product.status, 'active')

    def test_admin_patch_paid_sets_product_sold_and_clears_cart(self):
        request = self.factory.patch(
            f'/api/orders/admin/{self.order.pk}/',
            {'payment_status': 'paid'},
            format='json'
        )
        force_authenticate(request, user=self.admin)
        response = AdminOrderDetailView.as_view()(request, pk=self.order.pk)

        self.assertEqual(response.status_code, 200)
        self.product.refresh_from_db()
        self.assertEqual(self.product.status, 'sold')
        self.assertEqual(CartItem.objects.filter(cart=self.cart).count(), 0)

    def test_admin_patch_cancelled_releases_product(self):
        self.product.status = 'sold'
        self.product.save()

        request = self.factory.patch(
            f'/api/orders/admin/{self.order.pk}/',
            {'status': 'cancelled'},
            format='json'
        )
        force_authenticate(request, user=self.admin)
        response = AdminOrderDetailView.as_view()(request, pk=self.order.pk)

        self.assertEqual(response.status_code, 200)
        self.product.refresh_from_db()
        self.assertEqual(self.product.status, 'active')

    def test_admin_can_set_out_for_delivery_status(self):
        request = self.factory.patch(
            f'/api/orders/admin/{self.order.pk}/',
            {'status': 'out_for_delivery'},
            format='json',
        )
        force_authenticate(request, user=self.admin)
        response = AdminOrderDetailView.as_view()(request, pk=self.order.pk)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['status'], 'out_for_delivery')
        self.product.refresh_from_db()
        self.assertEqual(self.product.status, 'sold')
        self.assertEqual(CartItem.objects.filter(cart=self.cart).count(), 0)

    def test_admin_cannot_reopen_cancelled_order(self):
        self.order.status = 'cancelled'
        self.order.save(update_fields=['status'])

        request = self.factory.patch(
            f'/api/orders/admin/{self.order.pk}/',
            {'status': 'shipped'},
            format='json',
        )
        force_authenticate(request, user=self.admin)
        response = AdminOrderDetailView.as_view()(request, pk=self.order.pk)

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.data['detail'],
            'Order status cannot change from cancelled to shipped.',
        )
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, 'cancelled')
        self.assertEqual(self.product.status, 'active')

    def test_admin_can_create_return_request_from_delivered_order(self):
        self.order.status = 'delivered'
        self.order.save(update_fields=['status'])

        request = self.factory.patch(
            f'/api/orders/admin/{self.order.pk}/',
            {'status': 'return_requested', 'return_reason': 'Product arrived damaged'},
            format='json',
        )
        force_authenticate(request, user=self.admin)
        response = AdminOrderDetailView.as_view()(request, pk=self.order.pk)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['status'], 'return_requested')
        self.assertEqual(response.data['return_request']['reason'], 'Product arrived damaged')
        self.assertEqual(response.data['return_request']['status'], 'pending')

    def test_admin_return_request_requires_a_reason(self):
        self.order.status = 'delivered'
        self.order.save(update_fields=['status'])

        request = self.factory.patch(
            f'/api/orders/admin/{self.order.pk}/',
            {'status': 'return_requested', 'return_reason': '   '},
            format='json',
        )
        force_authenticate(request, user=self.admin)
        response = AdminOrderDetailView.as_view()(request, pk=self.order.pk)

        self.assertEqual(response.status_code, 400)
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, 'delivered')
        self.assertFalse(OrderReturn.objects.filter(order=self.order).exists())

    def test_admin_order_list_supports_sorting_and_server_pagination(self):
        second_order = Order.objects.create(
            user=self.user,
            address=self.address,
            total_amount='1200.00',
            payment_method='cod',
            payment_status='cod',
            status='confirmed',
        )
        older_created_at = timezone.now() - timedelta(days=2)
        newer_created_at = timezone.now() - timedelta(days=1)
        Order.objects.filter(pk=self.order.pk).update(created_at=older_created_at)
        Order.objects.filter(pk=second_order.pk).update(created_at=newer_created_at)

        request = self.factory.get(
            '/api/orders/admin/',
            {'sort': 'oldest', 'page': 2, 'page_size': 1},
        )
        force_authenticate(request, user=self.admin)
        response = AdminOrderListView.as_view()(request)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['count'], 2)
        self.assertEqual(len(response.data['results']), 1)
        self.assertEqual(response.data['results'][0]['id'], second_order.id)
        self.assertEqual(response.data['metrics']['total'], 2)

        request = self.factory.get(
            '/api/orders/admin/',
            {'sort': 'highest_total', 'page': 1, 'page_size': 1},
        )
        force_authenticate(request, user=self.admin)
        response = AdminOrderListView.as_view()(request)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['results'][0]['id'], second_order.id)

    def test_admin_can_update_tracking_details_for_customer(self):
        tracking_details = {
            'carrier_name': 'Fast Parcel',
            'tracking_number': 'TRACK-12345',
            'tracking_url': 'https://carrier.example/track/TRACK-12345',
            'estimated_delivery_date': '2026-12-01',
        }
        request = self.factory.patch(
            f'/api/orders/admin/{self.order.pk}/',
            tracking_details,
            format='json',
        )
        force_authenticate(request, user=self.admin)
        admin_response = AdminOrderDetailView.as_view()(request, pk=self.order.pk)

        self.assertEqual(admin_response.status_code, 200)
        for field, value in tracking_details.items():
            self.assertEqual(admin_response.data[field], value)
        self.assertEqual(CartItem.objects.filter(cart=self.cart).count(), 1)

        request = self.factory.get(f'/api/orders/{self.order.pk}/')
        force_authenticate(request, user=self.user)
        customer_response = OrderDetailView.as_view()(request, pk=self.order.pk)

        self.assertEqual(customer_response.status_code, 200)
        for field, value in tracking_details.items():
            self.assertEqual(customer_response.data[field], value)

    def test_admin_tracking_update_rejects_invalid_url(self):
        request = self.factory.patch(
            f'/api/orders/admin/{self.order.pk}/',
            {'tracking_url': 'not a valid URL'},
            format='json',
        )
        force_authenticate(request, user=self.admin)
        response = AdminOrderDetailView.as_view()(request, pk=self.order.pk)

        self.assertEqual(response.status_code, 400)
        self.assertIn('tracking_url', response.data)

    def test_customer_order_list_includes_tracking_details(self):
        self.order.carrier_name = 'Fast Parcel'
        self.order.tracking_number = 'TRACK-12345'
        self.order.save(update_fields=['carrier_name', 'tracking_number'])

        request = self.factory.get('/api/orders/')
        force_authenticate(request, user=self.user)
        response = OrderListView.as_view()(request)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]['carrier_name'], 'Fast Parcel')
        self.assertEqual(response.data[0]['tracking_number'], 'TRACK-12345')

    @patch('requests.post')
    def test_checkout_online_payment_keeps_product_archived_and_in_cart(self, mock_post):
        mock_post.return_value.status_code = 200
        mock_post.return_value.json.return_value = {'id': 'order_rz_123'}

        # Prepare product in active reservation in cart
        self.product.status = 'archived'
        self.product.reserved_by = self.user
        self.product.reserved_until = timezone.now() + timedelta(minutes=15)
        self.product.save()
        self.cart.items.all().delete()
        CartItem.objects.create(cart=self.cart, product=self.product)

        with self.settings(RAZORPAY_KEY_ID='test_key', RAZORPAY_KEY_SECRET='test_secret'):
            request = self.factory.post(
                '/api/orders/checkout/',
                {'address_id': self.address.pk, 'payment_method': 'razorpay'},
                format='json'
            )
            force_authenticate(request, user=self.user)
            response = CheckoutView.as_view()(request)

            self.assertEqual(response.status_code, 201)
            self.assertEqual(response.data['status'], 'pending')
            self.assertEqual(response.data['payment_status'], 'pending')
            self.product.refresh_from_db()
            # Product MUST be archived while in someone's cart
            self.assertEqual(self.product.status, 'archived')
            # Cart MUST still have the product
            self.assertEqual(CartItem.objects.filter(cart=self.cart).count(), 1)

    def test_cod_checkout_confirms_order_and_clears_cart(self):
        self.product.status = 'archived'
        self.product.reserved_by = self.user
        self.product.reserved_until = timezone.now() + timedelta(minutes=15)
        self.product.save()

        request = self.factory.post(
            '/api/orders/checkout/',
            {'address_id': self.address.pk, 'payment_method': 'cod'},
            format='json',
        )
        force_authenticate(request, user=self.user)

        response = CheckoutView.as_view()(request)

        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['status'], 'confirmed')
        self.assertEqual(response.data['payment_status'], 'cod')
        self.product.refresh_from_db()
        self.assertEqual(self.product.status, 'sold')
        self.assertEqual(CartItem.objects.filter(cart=self.cart).count(), 0)

    def test_checkout_rejects_upi_as_a_standalone_payment_method(self):
        request = self.factory.post(
            '/api/orders/checkout/',
            {'address_id': self.address.pk, 'payment_method': 'upi'},
            format='json',
        )
        force_authenticate(request, user=self.user)

        response = CheckoutView.as_view()(request)

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data['detail'], 'Invalid payment method.')

    def test_user_return_request_sets_status_to_return_requested(self):
        self.order.status = 'delivered'
        self.order.save()
        self.product.status = 'sold'
        self.product.save()

        request = self.factory.post(
            f'/api/orders/{self.order.pk}/return/',
            {'reason': 'Defective screen flickering'},
            format='json'
        )
        force_authenticate(request, user=self.user)
        response = OrderReturnView.as_view()(request, pk=self.order.pk)

        self.assertEqual(response.status_code, 200)
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, 'return_requested')
        self.assertTrue(OrderReturn.objects.filter(order=self.order, status='pending').exists())
        # Product is still sold until admin allows
        self.product.refresh_from_db()
        self.assertEqual(self.product.status, 'sold')

    def test_admin_allow_return_approves_only_without_refund_or_restock(self):
        self.order.status = 'return_requested'
        self.order.save()
        self.product.status = 'sold'
        self.product.save()
        OrderReturn.objects.create(order=self.order, reason='Wrong size', status='pending')

        request = self.factory.post(
            f'/api/orders/admin/returns/{self.order.pk}/action/',
            {'action': 'approve', 'admin_comment': 'Item received and verified in store.'},
            format='json'
        )
        force_authenticate(request, user=self.admin)
        response = AdminReturnActionView.as_view()(request, pk=self.order.pk)

        self.assertEqual(response.status_code, 200)
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, 'return_requested')
        ret_req = OrderReturn.objects.get(order=self.order)
        self.assertEqual(ret_req.status, 'approved')
        self.assertEqual(ret_req.admin_comment, 'Item received and verified in store.')
        # Product remains sold until the return is completed after receipt.
        self.product.refresh_from_db()
        self.assertEqual(self.product.status, 'sold')

    def test_admin_complete_return_marks_returned_refunds_and_restocks(self):
        self.order.status = 'return_requested'
        self.order.payment_status = 'paid'
        self.order.save(update_fields=['status', 'payment_status'])
        self.product.status = 'sold'
        self.product.save(update_fields=['status'])
        OrderReturn.objects.create(order=self.order, reason='Wrong size', status='approved')

        request = self.factory.post(
            f'/api/orders/admin/returns/{self.order.pk}/action/',
            {'action': 'complete', 'admin_comment': 'Item received and verified'},
            format='json',
        )
        force_authenticate(request, user=self.admin)
        response = AdminReturnActionView.as_view()(request, pk=self.order.pk)

        self.assertEqual(response.status_code, 200)
        self.order.refresh_from_db()
        self.product.refresh_from_db()
        self.assertEqual(self.order.status, 'returned')
        self.assertEqual(self.order.payment_status, 'refunded')
        self.assertEqual(self.product.status, 'active')

    def test_admin_reject_return_keeps_product_sold_and_sets_delivered(self):
        self.order.status = 'return_requested'
        self.order.save()
        self.product.status = 'sold'
        self.product.save()
        OrderReturn.objects.create(order=self.order, reason='Changed my mind', status='pending')

        request = self.factory.post(
            f'/api/orders/admin/returns/{self.order.pk}/action/',
            {'action': 'reject', 'admin_comment': 'Policy requires returning within 7 days.'},
            format='json'
        )
        force_authenticate(request, user=self.admin)
        response = AdminReturnActionView.as_view()(request, pk=self.order.pk)

        self.assertEqual(response.status_code, 200)
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, 'delivered')
        ret_req = OrderReturn.objects.get(order=self.order)
        self.assertEqual(ret_req.status, 'rejected')
        self.product.refresh_from_db()
        self.assertEqual(self.product.status, 'sold')

    def test_customer_returns_endpoint_lists_returns_and_cancellations(self):
        self.order.status = 'return_requested'
        self.order.save()
        OrderReturn.objects.create(order=self.order, reason='Test reason')

        request = self.factory.get('/api/orders/returns/')
        force_authenticate(request, user=self.user)
        response = CustomerReturnsListView.as_view()(request)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]['id'], self.order.id)
        self.assertIsNotNone(response.data[0]['return_request'])

