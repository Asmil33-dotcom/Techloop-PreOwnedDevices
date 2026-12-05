from datetime import timedelta

from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from .models import ComboOffer


class ComboOfferApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_user(
            username='store-admin',
            email='store-admin@example.com',
            password='test-password',
            role='admin'
        )
        self.customer = User.objects.create_user(
            username='offer-customer',
            email='offer-customer@example.com',
            password='test-password'
        )
        self.other_customer = User.objects.create_user(
            username='other-offer-customer',
            email='other-offer-customer@example.com',
            password='test-password'
        )
        self.active_offer = ComboOffer.objects.create(
            title='Phone and case',
            description='A discounted standalone offer.',
            original_price='1200.00',
            offer_price='999.00',
            status='active'
        )
        self.inactive_offer = ComboOffer.objects.create(
            title='Hidden deal',
            description='Not currently available.',
            original_price='100.00',
            offer_price='80.00',
            status='archived'
        )

    def test_public_list_contains_only_active_offers(self):
        response = self.client.get(reverse('combo-offers-list'))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [offer['id'] for offer in response.data],
            [self.active_offer.id]
        )

    def test_admin_list_is_paginated(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.get(
            reverse('combo-offers-list'),
            {'admin_view': 'true', 'page': 2, 'page_size': 1}
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['count'], 2)
        self.assertEqual(len(response.data['results']), 1)

    def test_admin_public_browse_contains_only_active_offers(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.get(reverse('combo-offers-list'))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [offer['id'] for offer in response.data['results']],
            [self.active_offer.id]
        )

    def test_public_can_load_active_offer_details(self):
        response = self.client.get(
            reverse('combo-offers-detail', kwargs={'pk': self.active_offer.pk})
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['title'], self.active_offer.title)

    def test_public_cannot_load_inactive_offer_details(self):
        response = self.client.get(
            reverse('combo-offers-detail', kwargs={'pk': self.inactive_offer.pk})
        )

        self.assertEqual(response.status_code, 404)

    def test_admin_can_create_standalone_offer(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.post(
            reverse('combo-offers-list'),
            {
                'title': 'Laptop bundle',
                'description': 'A special offer.',
                'original_price': '20000.00',
                'offer_price': '17999.00',
                'status': 'draft'
            },
            format='json'
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['status'], 'draft')
        self.assertTrue(ComboOffer.objects.filter(
            title='Laptop bundle',
            status='draft'
        ).exists())

    def test_admin_can_change_offer_status(self):
        self.client.force_authenticate(user=self.admin)
        self.active_offer.reserved_by = self.customer
        self.active_offer.reserved_until = timezone.now() + timedelta(minutes=10)
        self.active_offer.save(update_fields=['reserved_by', 'reserved_until'])

        response = self.client.patch(
            reverse('combo-offers-detail', kwargs={'pk': self.active_offer.pk}),
            {'status': 'sold'},
            format='json'
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['status'], 'sold')
        self.active_offer.refresh_from_db()
        self.assertEqual(self.active_offer.status, 'sold')
        self.assertIsNone(self.active_offer.reserved_by)
        self.assertIsNone(self.active_offer.reserved_until)

    def test_admin_cannot_set_an_unknown_offer_status(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.patch(
            reverse('combo-offers-detail', kwargs={'pk': self.active_offer.pk}),
            {'status': 'unavailable'},
            format='json'
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.active_offer.status, 'active')

    def test_public_list_excludes_non_active_statuses(self):
        for status_value in ('draft', 'sold'):
            ComboOffer.objects.create(
                title='{} offer'.format(status_value),
                description='Not available to customers.',
                original_price='100.00',
                offer_price='80.00',
                status=status_value
            )

        response = self.client.get(reverse('combo-offers-list'))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [offer['id'] for offer in response.data],
            [self.active_offer.id]
        )

    def test_offer_price_must_be_less_than_original_price(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.post(
            reverse('combo-offers-list'),
            {
                'title': 'Invalid offer',
                'description': 'A price that is not discounted.',
                'original_price': '500.00',
                'offer_price': '500.00',
                'status': 'active'
            },
            format='json'
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('offer_price', response.data)

    def test_customers_cannot_manage_offers(self):
        response = self.client.post(
            reverse('combo-offers-list'),
            {
                'title': 'Unauthorized offer',
                'description': 'Should not be created.',
                'original_price': '500.00',
                'offer_price': '400.00',
                'status': 'active'
            },
            format='json'
        )

        self.assertIn(response.status_code, (401, 403))

    def test_customer_can_reserve_combo_offer_for_five_minutes(self):
        self.client.force_authenticate(user=self.customer)
        started_at = timezone.now()

        response = self.client.post(
            reverse('combo-offers-reserve', kwargs={'pk': self.active_offer.pk}),
            {},
            format='json'
        )

        finished_at = timezone.now()
        self.assertEqual(response.status_code, 200)
        self.active_offer.refresh_from_db()
        self.assertEqual(self.active_offer.status, 'archived')
        self.assertEqual(self.active_offer.reserved_by, self.customer)
        self.assertGreaterEqual(
            self.active_offer.reserved_until,
            started_at + timedelta(minutes=10)
        )
        self.assertLessEqual(
            self.active_offer.reserved_until,
            finished_at + timedelta(minutes=10)
        )

    def test_another_customer_cannot_reserve_an_already_reserved_offer(self):
        self.client.force_authenticate(user=self.customer)
        self.client.post(
            reverse('combo-offers-reserve', kwargs={'pk': self.active_offer.pk}),
            {},
            format='json'
        )
        self.client.force_authenticate(user=self.other_customer)

        response = self.client.post(
            reverse('combo-offers-reserve', kwargs={'pk': self.active_offer.pk}),
            {},
            format='json'
        )

        self.assertEqual(response.status_code, 409)
        self.active_offer.refresh_from_db()
        self.assertEqual(self.active_offer.status, 'archived')

    def test_customer_can_release_combo_offer_reservation(self):
        self.client.force_authenticate(user=self.customer)
        self.client.post(
            reverse('combo-offers-reserve', kwargs={'pk': self.active_offer.pk}),
            {},
            format='json'
        )

        response = self.client.post(
            reverse('combo-offers-release', kwargs={'pk': self.active_offer.pk}),
            {},
            format='json'
        )

        self.assertEqual(response.status_code, 200)
        self.active_offer.refresh_from_db()
        self.assertEqual(self.active_offer.status, 'active')
        self.assertIsNone(self.active_offer.reserved_until)
        self.assertIsNone(self.active_offer.reserved_by)

    def test_reserved_offer_is_archived_in_admin_list(self):
        self.client.force_authenticate(user=self.customer)
        self.client.post(
            reverse('combo-offers-reserve', kwargs={'pk': self.active_offer.pk}),
            {},
            format='json'
        )
        self.client.force_authenticate(user=self.admin)

        response = self.client.get(
            reverse('combo-offers-list'),
            {'admin_view': 'true'}
        )

        self.assertEqual(response.status_code, 200)
        offer_data = next(
            offer for offer in response.data['results']
            if offer['id'] == self.active_offer.id
        )
        self.assertEqual(offer_data['status'], 'archived')

    def test_expired_reservation_restores_offer_status(self):
        self.client.force_authenticate(user=self.customer)
        self.client.post(
            reverse('combo-offers-reserve', kwargs={'pk': self.active_offer.pk}),
            {},
            format='json'
        )
        self.active_offer.refresh_from_db()
        self.active_offer.reserved_until = timezone.now() - timedelta(seconds=1)
        self.active_offer.save(update_fields=['reserved_until'])

        response = self.client.get(reverse('combo-offers-list'))

        self.assertEqual(response.status_code, 200)
        self.active_offer.refresh_from_db()
        self.assertEqual(self.active_offer.status, 'active')
        self.assertIsNone(self.active_offer.reserved_by)
        self.assertIsNone(self.active_offer.reserved_until)

    def test_combo_offer_validation_rejects_invalid_inputs(self):
        self.client.force_authenticate(user=self.admin)

        # 1. Reject blank title
        res = self.client.post(reverse('combo-offers-list'), {
            'title': '   ',
            'description': 'Valid description',
            'original_price': '100.00',
            'offer_price': '80.00',
            'status': 'active'
        }, format='json')
        self.assertEqual(res.status_code, 400)
        self.assertIn('title', res.data)

        # 2. Reject blank description
        res = self.client.post(reverse('combo-offers-list'), {
            'title': 'Valid Title',
            'description': '   ',
            'original_price': '100.00',
            'offer_price': '80.00',
            'status': 'active'
        }, format='json')
        self.assertEqual(res.status_code, 400)
        self.assertIn('description', res.data)

        # 3. Reject offer price >= original price
        res = self.client.post(reverse('combo-offers-list'), {
            'title': 'Valid Title',
            'description': 'Valid description',
            'original_price': '100.00',
            'offer_price': '100.00',
            'status': 'active'
        }, format='json')
        self.assertEqual(res.status_code, 400)
        self.assertIn('offer_price', res.data)

        # 4. Reject zero or negative price
        res = self.client.post(reverse('combo-offers-list'), {
            'title': 'Valid Title',
            'description': 'Valid description',
            'original_price': '0.00',
            'offer_price': '10.00',
            'status': 'active'
        }, format='json')
        self.assertEqual(res.status_code, 400)
