from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from apps.accounts.models import User
from .models import Coupon


class ActiveCouponApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_user(
            username='coupon-admin',
            email='coupon-admin@example.com',
            password='test-password',
            role='admin'
        )
        self.active_coupon = Coupon.objects.create(
            code='SAVE10',
            discount_type='percentage',
            discount_value='10.00',
            min_order_amount='500.00',
            active=True
        )
        Coupon.objects.create(
            code='OLDDEAL',
            discount_type='fixed',
            discount_value='100.00',
            min_order_amount='0.00',
            active=False
        )

    def test_public_active_list_only_returns_active_coupons(self):
        response = self.client.get(reverse('coupons-active'))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [coupon['id'] for coupon in response.data],
            [self.active_coupon.id]
        )
        self.assertEqual(response.data[0]['code'], 'SAVE10')

    def test_regular_coupon_list_remains_authenticated(self):
        response = self.client.get(reverse('coupons-list'))

        self.assertIn(response.status_code, (401, 403))

    def test_coupon_bar_setting_is_publicly_readable(self):
        response = self.client.get(reverse('coupons-bar-settings'))

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data['enabled'])

    def test_admin_can_hide_coupon_bar_without_deactivating_coupons(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.patch(
            reverse('coupons-bar-settings'),
            {'enabled': False},
            format='json'
        )

        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data['enabled'])
        self.active_coupon.refresh_from_db()
        self.assertTrue(self.active_coupon.active)

        public_response = self.client.get(reverse('coupons-active'))
        self.assertEqual(public_response.status_code, 200)
        self.assertEqual(public_response.data, [])

    def test_customer_cannot_change_coupon_bar_setting(self):
        response = self.client.patch(
            reverse('coupons-bar-settings'),
            {'enabled': False},
            format='json'
        )

        self.assertIn(response.status_code, (401, 403))
