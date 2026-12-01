from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from .models import Review


class StoreReviewApiTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username='reviewer',
            email='reviewer@example.com',
            password='StrongPassword123!',
        )
        self.client.force_authenticate(user=self.user)

    def test_authenticated_user_can_create_store_review_without_product(self):
        response = self.client.post(
            '/api/reviews/',
            {'rating': 5, 'comment': 'Great store experience.'},
            format='json',
        )

        self.assertEqual(response.status_code, 201)
        self.assertNotIn('product', response.data)
        self.assertEqual(response.data['user_name'], self.user.username)
        self.assertEqual(response.data['user_email'], self.user.email)
        self.assertEqual(Review.objects.count(), 1)
        self.assertEqual(Review.objects.get().user, self.user)
