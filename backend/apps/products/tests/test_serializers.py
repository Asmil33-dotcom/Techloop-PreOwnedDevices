from django.test import TestCase

from apps.products.models import Category, Product
from apps.products.serializers import ProductSerializer


class ProductSerializerSpecificationsTests(TestCase):
    def setUp(self):
        self.category = Category.objects.create(name='Specifications test category')
        self.specifications = {
            'battery': '5000 mAh',
            'color': 'Black',
            'ram': '8 GB',
            'rom': '128 GB',
        }
        self.product_payload = {
            'category': self.category.pk,
            'name': 'Specifications test phone',
            'brand': 'TestBrand',
            'model': 'TestModel',
            'description': 'A phone used to test product specifications.',
            'price': '1000.00',
            'condition': 'good',
            'specifications': self.specifications.copy(),
        }
        self.product = Product.objects.create(
            category=self.category,
            name=self.product_payload['name'],
            brand=self.product_payload['brand'],
            model=self.product_payload['model'],
            description=self.product_payload['description'],
            price=self.product_payload['price'],
            condition=self.product_payload['condition'],
            specifications=self.specifications.copy(),
        )

    def test_creates_product_with_specifications(self):
        payload = self.product_payload.copy()
        payload['name'] = 'New specifications test phone'
        serializer = ProductSerializer(data=payload)

        self.assertTrue(serializer.is_valid(), serializer.errors)
        product = serializer.save()

        self.assertEqual(product.specifications, self.specifications)

    def test_rejects_non_object_specifications(self):
        payload = self.product_payload.copy()
        payload['specifications'] = ['5000 mAh', 'Black']
        serializer = ProductSerializer(data=payload)

        self.assertFalse(serializer.is_valid())
        self.assertIn('specifications', serializer.errors)

    def test_reads_specifications_from_the_database(self):
        product = Product.objects.get(pk=self.product.pk)

        serializer = ProductSerializer(product)

        self.assertEqual(serializer.data['specifications'], self.specifications)

    def test_updates_individual_specification_values(self):
        updated_specifications = {
            'battery': '5000 mAh',
            'color': 'Silver',
            'ram': '16 GB',
            'rom': '128 GB',
        }
        serializer = ProductSerializer(
            self.product,
            data={'specifications': updated_specifications},
            partial=True
        )

        self.assertTrue(serializer.is_valid(), serializer.errors)
        serializer.save()

        self.product.refresh_from_db()
        self.assertEqual(self.product.specifications, updated_specifications)

    def test_clears_existing_specification_with_empty_string(self):
        updated_specifications = {
            'battery': '',
            'color': 'Black',
            'ram': '8 GB',
            'rom': '128 GB',
        }
        serializer = ProductSerializer(
            self.product,
            data={'specifications': updated_specifications},
            partial=True
        )

        self.assertTrue(serializer.is_valid(), serializer.errors)
        serializer.save()

        self.product.refresh_from_db()
        self.assertEqual(
            self.product.specifications,
            {'color': 'Black', 'ram': '8 GB', 'rom': '128 GB'}
        )

    def test_clears_all_specifications_when_values_are_empty_strings(self):
        serializer = ProductSerializer(
            self.product,
            data={
                'specifications': {
                    'battery': '',
                    'color': '',
                    'ram': '',
                    'rom': '',
                }
            },
            partial=True
        )

        self.assertTrue(serializer.is_valid(), serializer.errors)
        serializer.save()

        self.product.refresh_from_db()
        self.assertIsNone(self.product.specifications)

    def test_saved_specifications_are_persisted(self):
        updated_specifications = {
            'battery': '6000 mAh',
            'color': 'Blue',
            'ram': '12 GB',
            'rom': '256 GB',
        }
        serializer = ProductSerializer(
            self.product,
            data={'specifications': updated_specifications},
            partial=True
        )

        self.assertTrue(serializer.is_valid(), serializer.errors)
        serializer.save()

        persisted_product = Product.objects.get(pk=self.product.pk)
        self.assertEqual(
            ProductSerializer(persisted_product).data['specifications'],
            updated_specifications
        )
