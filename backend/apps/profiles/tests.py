from io import BytesIO
from pathlib import Path
import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.test.utils import override_settings
from PIL import Image
from rest_framework.test import APIClient

from apps.accounts.models import User
from .models import Profile


class CreateProfileViewTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='profile-customer',
            email='profile-customer@example.com',
            password='StrongPassword123!'
        )
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def test_repeated_profile_creation_returns_existing_profile(self):
        first_response = self.client.post(
            '/api/profiles/',
            {'full_name': 'Profile Customer'},
            format='json'
        )
        second_response = self.client.post(
            '/api/profiles/',
            {'full_name': 'Different Name'},
            format='json'
        )

        self.assertEqual(first_response.status_code, 201)
        self.assertEqual(second_response.status_code, 201)
        self.assertEqual(second_response.data['id'], first_response.data['id'])
        self.assertEqual(Profile.objects.filter(user=self.user).count(), 1)


class ProfileImageApiTests(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.media_directory = tempfile.TemporaryDirectory(
            prefix='techloop-profile-image-tests-'
        )
        cls.settings_override = override_settings(
            MEDIA_ROOT=Path(cls.media_directory.name),
            STORAGES={
                'default': {
                    'BACKEND': 'django.core.files.storage.FileSystemStorage'
                },
                'staticfiles': {
                    'BACKEND': (
                        'django.contrib.staticfiles.storage.StaticFilesStorage'
                    )
                },
            }
        )
        cls.settings_override.enable()
        super().setUpClass()

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        cls.settings_override.disable()
        cls.media_directory.cleanup()

    def setUp(self):
        self.user = User.objects.create_user(
            username='profile-image-owner',
            email='profile-image-owner@example.com',
            password='test-password'
        )
        self.other_user = User.objects.create_user(
            username='other-profile-owner',
            email='other-profile-owner@example.com',
            password='test-password'
        )
        self.profile = Profile.objects.create(
            user=self.user,
            full_name='Profile Image Owner'
        )
        self.other_profile = Profile.objects.create(
            user=self.other_user,
            full_name='Other Profile Owner'
        )
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    @staticmethod
    def image_upload(name, image_format='JPEG'):
        content = BytesIO()
        Image.new('RGB', (8, 8), color='blue').save(content, format=image_format)
        return SimpleUploadedFile(
            name,
            content.getvalue(),
            content_type='image/jpeg'
        )

    def test_user_can_upload_and_replace_only_their_profile_photo(self):
        first_response = self.client.patch(
            '/api/profiles/me/',
            {'image': self.image_upload('first.jpg')},
            format='multipart'
        )
        self.assertEqual(first_response.status_code, 200)
        self.assertTrue(first_response.data['image'].startswith(
            'http://testserver/media/techloop/profiles/'
        ))

        first_image_name = self.profile.image.name
        replacement_response = self.client.patch(
            '/api/profiles/me/',
            {
                'user': self.other_user.pk,
                'image': self.image_upload('replacement.png', 'PNG'),
            },
            format='multipart'
        )

        self.assertEqual(replacement_response.status_code, 200)
        self.profile.refresh_from_db()
        self.other_profile.refresh_from_db()
        self.assertNotEqual(self.profile.image.name, first_image_name)
        self.assertEqual(
            self.profile.image.name.rsplit('/', 1)[-1],
            'replacement.png'
        )
        self.assertFalse(self.other_profile.image)

    def test_profile_upload_rejects_non_image_content(self):
        response = self.client.patch(
            '/api/profiles/me/',
            {
                'image': SimpleUploadedFile(
                    'fake.jpg',
                    b'not an image',
                    content_type='image/jpeg'
                )
            },
            format='multipart'
        )

        self.assertEqual(response.status_code, 400)
        self.profile.refresh_from_db()
        self.assertFalse(self.profile.image)
