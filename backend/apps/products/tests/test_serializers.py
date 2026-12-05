from django.test import TestCase

from apps.products.models import Category, CategorySpecification, Product
from apps.products.serializers import CategorySerializer, ProductSerializer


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


class CategorySpecificationSerializerTests(TestCase):
    def test_category_specifications_are_independent_and_ordered(self):
        laptop_serializer = CategorySerializer(data={
            'name': 'Laptop Specs',
            'specifications': [
                {'name': 'RAM', 'field_type': 'text', 'display_order': 0},
                {'name': 'Screen Size', 'field_type': 'number', 'display_order': 1},
            ]
        })
        phone_serializer = CategorySerializer(data={
            'name': 'Phone Specs',
            'specifications': [
                {'name': 'Camera', 'field_type': 'text', 'display_order': 0},
            ]
        })

        self.assertTrue(laptop_serializer.is_valid(), laptop_serializer.errors)
        self.assertTrue(phone_serializer.is_valid(), phone_serializer.errors)
        laptop = laptop_serializer.save()
        phone = phone_serializer.save()

        self.assertEqual(
            list(laptop.specifications.values_list('slug', flat=True)),
            ['ram', 'screen_size']
        )
        self.assertEqual(
            list(phone.specifications.values_list('slug', flat=True)),
            ['camera']
        )

    def test_rename_and_remove_keep_existing_product_values(self):
        category = Category.objects.create(name='Safe category edit')
        processor = CategorySpecification.objects.create(
            category=category,
            name='Processor',
            slug='processor'
        )
        memory = CategorySpecification.objects.create(
            category=category,
            name='RAM',
            slug='ram'
        )
        product = Product.objects.create(
            category=category,
            name='Safe edit product',
            brand='Test',
            model='Model',
            description='Product with existing specification values.',
            price='100.00',
            condition='good',
            specifications={'processor': 'Core i7', 'ram': '16 GB'}
        )
        serializer = CategorySerializer(
            category,
            data={
                'specifications': [
                    {
                        'id': processor.id,
                        'name': 'CPU',
                        'field_type': 'text',
                        'display_order': 0,
                    }
                ]
            },
            partial=True
        )

        self.assertTrue(serializer.is_valid(), serializer.errors)
        serializer.save()

        processor.refresh_from_db()
        memory.refresh_from_db()
        product.refresh_from_db()
        self.assertEqual(processor.name, 'CPU')
        self.assertEqual(processor.slug, 'processor')
        self.assertFalse(memory.is_active)
        self.assertEqual(
            product.specifications,
            {'processor': 'Core i7', 'ram': '16 GB'}
        )

    def test_rejects_duplicate_specification_names_case_insensitively(self):
        serializer = CategorySerializer(data={
            'name': 'Duplicate specs',
            'specifications': [
                {'name': 'Display Size'},
                {'name': 'display size'},
            ]
        })

        self.assertFalse(serializer.is_valid())
        self.assertIn('specifications', serializer.errors)

    def test_dropdown_requires_nonempty_options(self):
        serializer = CategorySerializer(data={
            'name': 'Dropdown specs',
            'specifications': [
                {
                    'name': 'Color',
                    'field_type': 'dropdown',
                    'options': [],
                }
            ]
        })

        self.assertFalse(serializer.is_valid())
        self.assertIn('specifications', serializer.errors)


class CategoryProductSpecificationValidationTests(TestCase):
    def setUp(self):
        self.category = Category.objects.create(name='Configured category')
        CategorySpecification.objects.create(
            category=self.category,
            name='Storage',
            slug='storage',
            field_type='number',
            is_required=True
        )
        CategorySpecification.objects.create(
            category=self.category,
            name='Color',
            slug='color',
            field_type='dropdown',
            options=['Black', 'Silver']
        )
        self.payload = {
            'category': self.category.pk,
            'name': 'Configured product',
            'brand': 'TestBrand',
            'model': 'TestModel',
            'description': 'A configured product.',
            'price': '1000.00',
            'condition': 'good',
            'specifications': {'storage': '512', 'color': 'Black'},
        }

    def test_accepts_configured_values_and_rejects_unknown_names(self):
        serializer = ProductSerializer(data=self.payload)

        self.assertTrue(serializer.is_valid(), serializer.errors)
        product = serializer.save()
        self.assertEqual(
            product.specifications,
            {'storage': '512', 'color': 'Black'}
        )

        invalid_payload = {**self.payload, 'specifications': {
            'storage': '512',
            'color': 'Black',
            'battery': '5000 mAh',
        }}
        invalid_serializer = ProductSerializer(data=invalid_payload)
        self.assertFalse(invalid_serializer.is_valid())
        self.assertIn('specifications', invalid_serializer.errors)

    def test_validates_required_number_and_dropdown_values(self):
        for values in (
            {'storage': '', 'color': 'Black'},
            {'storage': 'large', 'color': 'Black'},
            {'storage': '512', 'color': 'Blue'},
        ):
            serializer = ProductSerializer(data={
                **self.payload,
                'specifications': values,
            })
            self.assertFalse(serializer.is_valid())
            self.assertIn('specifications', serializer.errors)

    def test_category_change_archives_old_specification_values(self):
        product = Product.objects.create(
            category=self.category,
            name='Existing configured product',
            brand='TestBrand',
            model='TestModel',
            description='Existing product.',
            price='1000.00',
            condition='good',
            specifications={'storage': '512', 'color': 'Black'}
        )
        other_category = Category.objects.create(name='Other configured category')
        serializer = ProductSerializer(
            product,
            data={
                'category': other_category.pk,
                'specifications': {},
            },
            partial=True
        )

        self.assertTrue(serializer.is_valid(), serializer.errors)
        serializer.save()
        product.refresh_from_db()

        self.assertEqual(product.category_id, other_category.pk)
        self.assertIsNone(product.specifications)
        self.assertEqual(product.specification_history, [{
            'category_id': self.category.pk,
            'category_name': self.category.name,
            'specifications': {'storage': '512', 'color': 'Black'},
        }])
