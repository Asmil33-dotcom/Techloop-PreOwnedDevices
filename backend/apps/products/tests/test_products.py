from datetime import timedelta
from io import BytesIO, StringIO
import tempfile
from pathlib import Path
from unittest.mock import patch

from django.core.management import call_command
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.exceptions import ValidationError
from django.test import TestCase
from django.urls import reverse
from django.test.utils import override_settings
from django.utils import timezone
from cloudinary_storage.storage import MediaCloudinaryStorage
from PIL import Image
from rest_framework.test import APIClient

from apps.accounts.models import User
from config.image_validators import validate_image_file, MAX_IMAGE_UPLOAD_SIZE
from config.storage import TechLoopMediaCloudinaryStorage
from ..models import Category, CategorySpecification, Product, ProductImage


class ProductReservationLimitTests(TestCase):
    def setUp(self):
        self.category = Category.objects.create(name='Phones')
        self.customer = User.objects.create_user(
            username='customer',
            email='customer@example.com',
            password='test-password'
        )
        self.other_customer = User.objects.create_user(
            username='other-customer',
            email='other-customer@example.com',
            password='test-password'
        )
        self.products = [
            Product.objects.create(
                category=self.category,
                name='Test phone {}'.format(index),
                brand='Example',
                model='Model {}'.format(index),
                description='A test product.',
                price='500.00',
                condition='good',
                status='active'
            )
            for index in range(1, 5)
        ]
        self.client = APIClient()
        self.client.force_authenticate(user=self.customer)

    def reserve_product(self, product):
        return self.client.post(
            reverse('products-reserve', kwargs={'pk': product.pk}),
            {},
            format='json'
        )

    def release_product(self, product):
        return self.client.post(
            reverse('products-release', kwargs={'pk': product.pk}),
            {},
            format='json'
        )

    def test_reservation_expires_in_five_minutes(self):
        started_at = timezone.now()
        response = self.reserve_product(self.products[0])
        finished_at = timezone.now()

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['message'], 'Product reserved for 10 minutes.')
        self.products[0].refresh_from_db()
        self.assertGreaterEqual(
            self.products[0].reserved_until,
            started_at + timedelta(minutes=10)
        )
        self.assertLessEqual(
            self.products[0].reserved_until,
            finished_at + timedelta(minutes=10)
        )

    def test_customer_cannot_reserve_more_than_three_products(self):
        for product in self.products[:3]:
            self.assertEqual(self.reserve_product(product).status_code, 200)

        response = self.reserve_product(self.products[3])

        self.assertEqual(response.status_code, 400)
        self.assertIn('up to 3 products', response.data['message'])
        self.products[3].refresh_from_db()
        self.assertEqual(self.products[3].status, 'active')
        self.assertIsNone(self.products[3].reserved_by)

    def test_an_expired_reservation_does_not_count_toward_limit(self):
        for product in self.products[:3]:
            self.assertEqual(self.reserve_product(product).status_code, 200)

        expired_product = self.products[0]
        expired_product.refresh_from_db()
        expired_product.reserved_until = timezone.now() - timedelta(seconds=1)
        expired_product.save(update_fields=['reserved_until'])

        response = self.reserve_product(self.products[3])

        self.assertEqual(response.status_code, 200)
        expired_product.refresh_from_db()
        self.assertEqual(expired_product.status, 'active')
        self.assertIsNone(expired_product.reserved_by)

    def test_reservation_limit_is_per_customer(self):
        for product in self.products[:3]:
            self.assertEqual(self.reserve_product(product).status_code, 200)

        self.client.force_authenticate(user=self.other_customer)
        self.assertEqual(self.reserve_product(self.products[3]).status_code, 200)

    def test_customer_can_release_cart_reservation_immediately(self):
        self.assertEqual(self.reserve_product(self.products[0]).status_code, 200)

        response = self.release_product(self.products[0])

        self.assertEqual(response.status_code, 200)
        self.products[0].refresh_from_db()
        self.assertEqual(self.products[0].status, 'active')
        self.assertIsNone(self.products[0].reserved_until)
        self.assertIsNone(self.products[0].reserved_by)

    def test_customer_cannot_release_another_customers_reservation(self):
        self.assertEqual(self.reserve_product(self.products[0]).status_code, 200)
        self.client.force_authenticate(user=self.other_customer)

        response = self.release_product(self.products[0])

        self.assertEqual(response.status_code, 409)
        self.products[0].refresh_from_db()
        self.assertEqual(self.products[0].status, 'archived')
        self.assertEqual(self.products[0].reserved_by, self.customer)

    def test_release_does_not_reactivate_manually_archived_product(self):
        self.products[0].status = 'archived'
        self.products[0].save(update_fields=['status'])

        response = self.release_product(self.products[0])

        self.assertEqual(response.status_code, 200)
        self.products[0].refresh_from_db()
        self.assertEqual(self.products[0].status, 'archived')


class ProductImageApiTests(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.media_directory = tempfile.TemporaryDirectory(
            prefix='techloop-product-image-tests-'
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
        self.admin = User.objects.create_user(
            username='image-admin',
            email='image-admin@example.com',
            password='test-password',
            role='admin'
        )
        self.customer = User.objects.create_user(
            username='image-customer',
            email='image-customer@example.com',
            password='test-password'
        )
        self.category = Category.objects.create(name='Image test category')
        self.product = Product.objects.create(
            category=self.category,
            name='Image test product',
            brand='Example',
            model='Image test model',
            description='A product used for image tests.',
            price='50.00',
            condition='good',
            status='draft'
        )
        self.client = APIClient()

    @staticmethod
    def image_upload(name, image_format='JPEG'):
        content = BytesIO()
        Image.new('RGB', (8, 8), color='red').save(content, format=image_format)
        content_type = {
            'JPEG': 'image/jpeg',
            'PNG': 'image/png',
        }[image_format]
        return SimpleUploadedFile(name, content.getvalue(), content_type)

    def upload_url(self):
        return reverse('products-upload-images', kwargs={'pk': self.product.pk})

    def image_url(self, image_id):
        return reverse(
            'products-manage-image',
            kwargs={'pk': self.product.pk, 'image_id': image_id}
        )

    def test_admin_can_update_a_draft_product(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.patch(
            reverse('products-detail', kwargs={'pk': self.product.pk}),
            {'name': 'Updated draft product'},
            format='json'
        )

        self.assertEqual(response.status_code, 200)
        self.product.refresh_from_db()
        self.assertEqual(self.product.name, 'Updated draft product')

    def test_admin_can_upload_multiple_images_to_a_draft_product(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.post(
            self.upload_url(),
            {
                'images': [
                    self.image_upload('first.jpg'),
                    self.image_upload('second.png', 'PNG'),
                ]
            },
            format='multipart'
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(len(response.data), 2)
        self.assertEqual(set(response.data[0]), {'id', 'image', 'is_primary'})
        self.assertTrue(response.data[0]['image'].startswith(
            'http://testserver/media/techloop/products/'
        ))
        self.assertEqual(
            ProductImage.objects.filter(product=self.product).count(),
            2
        )
        self.assertTrue(response.data[0]['is_primary'])
        self.assertFalse(response.data[1]['is_primary'])

    def test_customer_cannot_upload_product_images(self):
        self.client.force_authenticate(user=self.customer)

        response = self.client.post(
            self.upload_url(),
            {'images': [self.image_upload('customer.jpg')]},
            format='multipart'
        )

        self.assertIn(response.status_code, (401, 403))
        self.assertFalse(ProductImage.objects.filter(product=self.product).exists())

    def test_upload_rejects_non_image_content(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.post(
            self.upload_url(),
            {
                'images': [
                    SimpleUploadedFile(
                        'fake.jpg',
                        b'not an image',
                        content_type='image/jpeg'
                    )
                ]
            },
            format='multipart'
        )

        self.assertEqual(response.status_code, 400)
        self.assertFalse(ProductImage.objects.filter(product=self.product).exists())

    def test_image_validator_rejects_files_over_the_size_limit(self):
        uploaded_file = SimpleUploadedFile(
            'oversized.jpg',
            b'x' * (MAX_IMAGE_UPLOAD_SIZE + 1),
            content_type='image/jpeg'
        )

        with self.assertRaises(ValidationError):
            validate_image_file(uploaded_file)

    def test_admin_can_replace_and_delete_a_product_image(self):
        self.client.force_authenticate(user=self.admin)
        upload_response = self.client.post(
            self.upload_url(),
            {
                'images': [
                    self.image_upload('primary.jpg'),
                    self.image_upload('secondary.jpg'),
                ]
            },
            format='multipart'
        )
        primary_id, secondary_id = [
            item['id'] for item in upload_response.data
        ]

        replacement_response = self.client.patch(
            self.image_url(secondary_id),
            {'image': self.image_upload('replacement.png', 'PNG')},
            format='multipart'
        )
        self.assertEqual(replacement_response.status_code, 200)
        self.assertEqual(
            ProductImage.objects.get(pk=secondary_id).image.name.rsplit('/', 1)[-1],
            'replacement.png'
        )

        delete_response = self.client.delete(self.image_url(primary_id))
        self.assertEqual(delete_response.status_code, 204)
        remaining_image = ProductImage.objects.get(product=self.product)
        self.assertTrue(remaining_image.is_primary)

    def test_replacement_is_admin_only(self):
        self.client.force_authenticate(user=self.admin)
        upload_response = self.client.post(
            self.upload_url(),
            {'images': [self.image_upload('admin.jpg')]},
            format='multipart'
        )
        image_id = upload_response.data[0]['id']
        self.client.force_authenticate(user=self.customer)

        response = self.client.patch(
            self.image_url(image_id),
            {'image': self.image_upload('customer.png', 'PNG')},
            format='multipart'
        )

        self.assertIn(response.status_code, (401, 403))

    def test_legacy_local_image_urls_stay_local_until_migrated(self):
        storage = TechLoopMediaCloudinaryStorage()

        self.assertEqual(
            storage.url('products/legacy-image.jpg'),
            '/media/products/legacy-image.jpg'
        )

    def test_migration_command_defaults_to_a_non_mutating_dry_run(self):
        legacy_category = Category.objects.create(
            name='Legacy image category',
            image='categories/legacy.jpg'
        )
        category_media = Path(self.media_directory.name, 'categories')
        category_media.mkdir(exist_ok=True)
        (category_media / 'legacy.jpg').write_bytes(b'legacy media')
        output = StringIO()
        call_command('migrate_media_to_cloudinary', stdout=output)

        legacy_category.refresh_from_db()
        self.assertEqual(legacy_category.image.name, 'categories/legacy.jpg')
        self.assertTrue((category_media / 'legacy.jpg').is_file())
        self.assertIn('Dry run: 1 image reference(s)', output.getvalue())

    @patch.object(MediaCloudinaryStorage, 'delete')
    def test_product_deletion_cleans_cloudinary_image_assets(self, delete_image):
        ProductImage.objects.create(
            product=self.product,
            image='techloop/products/old-image.jpg'
        )
        field = ProductImage._meta.get_field('image')
        with patch.object(field, 'storage', MediaCloudinaryStorage()):
            ProductImage.objects.get(product=self.product).delete()

        delete_image.assert_called_once_with(
            'techloop/products/old-image.jpg'
        )


class ProductAndCategoryValidationTests(TestCase):
    def setUp(self):
        self.category = Category.objects.create(name='Laptops', is_active=True)
        self.inactive_category = Category.objects.create(name='Old Tech', is_active=False)
        self.admin = User.objects.create_user(
            username='product-admin',
            email='product-admin@example.com',
            password='test-password',
            role='admin'
        )
        self.customer = User.objects.create_user(
            username='product-customer',
            email='product-customer@example.com',
            password='test-password',
            role='customer'
        )
        self.client = APIClient()
        self.client.force_authenticate(user=self.admin)

    def test_category_rejects_blank_name(self):
        response = self.client.post(reverse('categories-list'), {'name': '   '}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('name', response.data)

    def test_category_rejects_duplicate_case_insensitive_name(self):
        response = self.client.post(reverse('categories-list'), {'name': 'laptops'}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('name', response.data)

    def test_admin_can_create_category_with_specifications(self):
        response = self.client.post(
            reverse('categories-list'),
            {
                'name': 'Admin API category',
                'specifications': [
                    {
                        'name': 'Storage',
                        'field_type': 'dropdown',
                        'options': ['256 GB', '512 GB'],
                        'display_order': 0,
                    }
                ],
            },
            format='json'
        )

        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['specifications'][0]['name'], 'Storage')
        self.assertEqual(
            response.data['specifications'][0]['options'],
            ['256 GB', '512 GB']
        )

    def test_product_rejects_price_less_than_or_equal_to_zero(self):
        payload = {
            'category': self.category.id,
            'name': 'MacBook Pro',
            'brand': 'Apple',
            'model': 'M1',
            'description': 'Laptop in good condition.',
            'price': '0.00',
            'condition': 'good',
            'status': 'active'
        }
        response = self.client.post(reverse('products-list'), payload, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('price', response.data)

    def test_product_rejects_negative_shipment_charge(self):
        payload = {
            'category': self.category.id,
            'name': 'MacBook Pro',
            'brand': 'Apple',
            'model': 'M1',
            'description': 'Laptop in good condition.',
            'price': '45000.00',
            'shipment_charge': '-10.00',
            'condition': 'good',
            'status': 'active'
        }
        response = self.client.post(reverse('products-list'), payload, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('shipment_charge', response.data)

    def test_product_rejects_blank_strings(self):
        payload = {
            'category': self.category.id,
            'name': '   ',
            'brand': '   ',
            'model': '   ',
            'description': '   ',
            'price': '1000.00',
            'condition': 'good',
            'status': 'active'
        }
        response = self.client.post(reverse('products-list'), payload, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('name', response.data)
        self.assertIn('brand', response.data)
        self.assertIn('model', response.data)
        self.assertIn('description', response.data)

    def test_product_rejects_inactive_category(self):
        payload = {
            'category': self.inactive_category.id,
            'name': 'Old Phone',
            'brand': 'Nokia',
            'model': '3310',
            'description': 'Classic phone.',
            'price': '500.00',
            'condition': 'good',
            'status': 'active'
        }
        response = self.client.post(reverse('products-list'), payload, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('category', response.data)

    def test_customers_can_read_but_cannot_modify_category_specifications(self):
        specification = CategorySpecification.objects.create(
            category=self.category,
            name='RAM',
            slug='ram'
        )
        customer_client = APIClient()
        customer_client.force_authenticate(user=self.customer)

        list_response = customer_client.get(reverse('categories-list'))
        self.assertEqual(list_response.status_code, 200)
        categories = (
            list_response.data
            if isinstance(list_response.data, list)
            else list_response.data['results']
        )
        returned_category = next(
            item for item in categories if item['id'] == self.category.pk
        )
        self.assertEqual(
            returned_category['specifications'][0]['id'],
            specification.id
        )

        create_response = customer_client.post(
            reverse('categories-list'),
            {
                'name': 'Customer category',
                'specifications': [{'name': 'Storage'}],
            },
            format='json'
        )
        update_response = customer_client.patch(
            reverse('categories-detail', args=[self.category.pk]),
            {'specifications': []},
            format='json'
        )
        self.assertEqual(create_response.status_code, 403)
        self.assertEqual(update_response.status_code, 403)

