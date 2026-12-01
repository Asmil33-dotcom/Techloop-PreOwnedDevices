from datetime import timedelta

from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.combo_offers.models import ComboOffer
from apps.products.models import Category, Product

from .models import Cart, CartItem


class CartApiTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='cart-customer',
            email='cart-customer@example.com',
            password='test-password'
        )
        self.other_user = User.objects.create_user(
            username='other-cart-customer',
            email='other-cart-customer@example.com',
            password='test-password'
        )
        category = Category.objects.create(name='Cart phones')
        self.product = Product.objects.create(
            category=category,
            name='Cart phone',
            brand='Example',
            model='Model',
            description='A product for cart tests.',
            price='500.00',
            condition='good',
            status='active'
        )
        self.offer = ComboOffer.objects.create(
            title='Cart offer',
            description='An offer for cart tests.',
            original_price='1200.00',
            offer_price='999.00',
            status='active'
        )
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def test_add_product_persists_cart_item_and_reservation(self):
        response = self.client.post(
            reverse('cart-items'),
            {'product_id': self.product.pk},
            format='json'
        )

        self.assertEqual(response.status_code, 201)
        self.assertTrue(response.data['created'])
        self.assertEqual(CartItem.objects.count(), 1)
        self.product.refresh_from_db()
        self.assertEqual(self.product.reserved_by, self.user)
        self.assertEqual(self.product.status, 'archived')
        self.assertTrue(response.data['item']['reservation_valid'])

    def test_get_cart_returns_saved_product_items(self):
        self.client.post(
            reverse('cart-items'),
            {'product_id': self.product.pk},
            format='json'
        )

        response = self.client.get(reverse('cart'))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data['items']), 1)
        self.assertEqual(
            response.data['items'][0]['product']['id'],
            self.product.pk
        )

    def test_adding_same_product_is_idempotent(self):
        url = reverse('cart-items')
        first_response = self.client.post(
            url,
            {'product_id': self.product.pk},
            format='json'
        )
        reserved_until = first_response.data['item']['product']['reserved_until']

        response = self.client.post(
            url,
            {'product_id': self.product.pk},
            format='json'
        )

        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data['created'])
        self.assertEqual(CartItem.objects.count(), 1)
        self.product.refresh_from_db()
        self.assertEqual(
            self.product.reserved_until,
            parse_datetime(reserved_until)
        )

    def test_expired_item_can_be_reserved_again(self):
        self.client.post(
            reverse('cart-items'),
            {'product_id': self.product.pk},
            format='json'
        )
        self.product.refresh_from_db()
        self.product.reserved_until = timezone.now() - timedelta(seconds=1)
        self.product.save(update_fields=['reserved_until'])

        response = self.client.post(
            reverse('cart-items'),
            {'product_id': self.product.pk},
            format='json'
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data['renewed'])
        self.assertTrue(response.data['item']['reservation_valid'])
        self.assertEqual(CartItem.objects.count(), 1)

    def test_remove_releases_reservation_and_cart_item(self):
        add_response = self.client.post(
            reverse('cart-items'),
            {'product_id': self.product.pk},
            format='json'
        )

        response = self.client.delete(
            reverse(
                'cart-item-detail',
                kwargs={'pk': add_response.data['item']['id']}
            )
        )

        self.assertEqual(response.status_code, 204)
        self.assertFalse(CartItem.objects.exists())
        self.product.refresh_from_db()
        self.assertEqual(self.product.status, 'active')
        self.assertIsNone(self.product.reserved_by)

    def test_customer_can_remove_item_reserved_by_another_customer(self):
        add_response = self.client.post(
            reverse('cart-items'),
            {'product_id': self.product.pk},
            format='json'
        )
        self.product.refresh_from_db()
        self.product.reserved_until = timezone.now() - timedelta(seconds=1)
        self.product.save(update_fields=['reserved_until'])

        self.client.force_authenticate(user=self.other_user)
        self.client.post(
            reverse('cart-items'),
            {'product_id': self.product.pk},
            format='json'
        )
        self.product.refresh_from_db()
        other_reservation_expiry = self.product.reserved_until

        self.client.force_authenticate(user=self.user)
        response = self.client.delete(
            reverse(
                'cart-item-detail',
                kwargs={'pk': add_response.data['item']['id']}
            )
        )

        self.assertEqual(response.status_code, 204)
        self.assertFalse(CartItem.objects.filter(cart__user=self.user).exists())
        self.product.refresh_from_db()
        self.assertEqual(self.product.reserved_by, self.other_user)
        self.assertEqual(self.product.reserved_until, other_reservation_expiry)

    def test_cart_is_private_to_authenticated_user(self):
        self.client.post(
            reverse('cart-items'),
            {'product_id': self.product.pk},
            format='json'
        )
        self.client.force_authenticate(user=self.other_user)

        response = self.client.get(reverse('cart'))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['items'], [])
        self.assertEqual(Cart.objects.filter(user=self.user).count(), 1)
        self.assertEqual(
            Cart.objects.get(user=self.other_user).items.count(),
            0
        )

    def test_combo_offer_is_added_and_returned_in_cart_shape(self):
        response = self.client.post(
            reverse('cart-items'),
            {'combo_offer_id': self.offer.pk},
            format='json'
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(
            response.data['item']['product']['name'],
            self.offer.title
        )
        self.assertEqual(CartItem.objects.count(), 1)

    def test_expired_item_is_automatically_removed_from_cart_on_get(self):
        self.client.post(
            reverse('cart-items'),
            {'product_id': self.product.pk},
            format='json'
        )
        self.assertEqual(CartItem.objects.count(), 1)

        # Fast forward product reservation to the past (expired)
        self.product.refresh_from_db()
        self.product.reserved_until = timezone.now() - timedelta(seconds=1)
        self.product.save(update_fields=['reserved_until'])

        # Fetch cart - expired reservation should be released and item removed
        response = self.client.get(reverse('cart'))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['items'], [])
        self.assertEqual(CartItem.objects.count(), 0)
        self.product.refresh_from_db()
        self.assertEqual(self.product.status, 'active')
        self.assertIsNone(self.product.reserved_by)
        self.assertIsNone(self.product.reserved_until)

    def test_add_rejects_missing_or_ambiguous_target(self):
        response = self.client.post(reverse('cart-items'), {}, format='json')

        self.assertEqual(response.status_code, 400)
        self.assertFalse(Cart.objects.exists())
