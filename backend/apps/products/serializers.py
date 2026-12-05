from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.utils.text import slugify
from rest_framework import serializers

from .models import Category, CategorySpecification, Product, ProductImage


class CategorySpecificationSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(required=False)

    class Meta:
        model = CategorySpecification
        fields = [
            'id',
            'name',
            'slug',
            'field_type',
            'is_required',
            'options',
            'display_order',
            'is_active',
        ]
        read_only_fields = ['slug']
    def validate_name(self, value):
        name = (value or '').strip()
        if not name:
            raise serializers.ValidationError('Specification name cannot be blank.')
        return name

    def validate_options(self, value):
        if not isinstance(value, list):
            raise serializers.ValidationError('Options must be a list of text values.')
        if any(not isinstance(option, str) for option in value):
            raise serializers.ValidationError('Options must be text values.')
        options = [option.strip() for option in value]
        if any(not option for option in options):
            raise serializers.ValidationError('Dropdown options cannot be blank.')
        if len({option.casefold() for option in options}) != len(options):
            raise serializers.ValidationError('Dropdown options must be unique.')
        return options

    def validate(self, attrs):
        field_type = attrs.get(
            'field_type',
            self.instance.field_type if self.instance else 'text'
        )
        options = attrs.get(
            'options',
            self.instance.options if self.instance else []
        )
        if field_type == 'dropdown' and not options:
            raise serializers.ValidationError({
                'options': 'Add at least one option for a dropdown.'
            })
        if field_type != 'dropdown' and options:
            raise serializers.ValidationError({
                'options': 'Options are only supported for dropdown fields.'
            })
        return attrs


class CategorySerializer(serializers.ModelSerializer):
    specifications = CategorySpecificationSerializer(many=True, required=False)

    class Meta:
        model = Category
        fields = '__all__'

    def validate(self, attrs):
        specifications = attrs.get('specifications')
        if specifications is not None:
            names = [item['name'].casefold() for item in specifications]
            if len(names) != len(set(names)):
                raise serializers.ValidationError({
                    'specifications': 'Specification names must be unique within a category.'
                })

            ids = [item['id'] for item in specifications if 'id' in item]
            if len(ids) != len(set(ids)):
                raise serializers.ValidationError({
                    'specifications': 'A specification cannot be listed more than once.'
                })
            if ids and (
                not self.instance or
                self.instance.specifications.filter(id__in=ids).count() != len(ids)
            ):
                raise serializers.ValidationError({
                    'specifications': 'Specifications must belong to this category.'
                })
        return attrs

    @staticmethod
    def _new_slug(category, name):
        base_slug = slugify(name).replace('-', '_')[:100] or 'specification'
        slug = base_slug
        suffix = 2
        while category.specifications.filter(slug=slug).exists():
            suffix_text = f'_{suffix}'
            slug = f'{base_slug[:100 - len(suffix_text)]}{suffix_text}'
            suffix += 1
        return slug

    @staticmethod
    def _sync_specifications(category, specifications):
        existing = {
            specification.id: specification
            for specification in category.specifications.all()
        }
        submitted_ids = {
            item['id'] for item in specifications if 'id' in item
        }

        for specification in existing.values():
            if specification.is_active and specification.id not in submitted_ids:
                specification.is_active = False
                specification.save(update_fields=['is_active'])

        for index, item in enumerate(specifications):
            data = dict(item)
            specification_id = data.pop('id', None)
            data.setdefault('display_order', index)
            data.setdefault('is_active', True)
            if specification_id:
                specification = existing[specification_id]
                for field, value in data.items():
                    setattr(specification, field, value)
                specification.save()
            else:
                data['category'] = category
                data['slug'] = CategorySerializer._new_slug(
                    category,
                    data['name']
                )
                CategorySpecification.objects.create(**data)

    @transaction.atomic
    def create(self, validated_data):
        specifications = validated_data.pop('specifications', None)
        category = super().create(validated_data)
        if specifications is not None:
            self._sync_specifications(category, specifications)
        return category

    @transaction.atomic
    def update(self, instance, validated_data):
        specifications = validated_data.pop('specifications', None)
        category = super().update(instance, validated_data)
        if specifications is not None:
            self._sync_specifications(category, specifications)
        return category

    def validate_name(self, value):
        name = (value or '').strip()
        if not name:
            raise serializers.ValidationError('Category name cannot be blank.')
        if len(name) > 100:
            raise serializers.ValidationError('Category name cannot exceed 100 characters.')
        qs = Category.objects.filter(name__iexact=name)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError('A category with this name already exists.')
        return name

    def validate_description(self, value):
        if value is None:
            return None
        return value.strip()


class ProductImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductImage
        fields = ['id', 'image', 'is_primary']


class ProductSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(
        source='category.name',
        read_only=True
    )
    images = ProductImageSerializer(many=True, read_only=True)
    price = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        min_value=Decimal('0.01'),
        error_messages={
            'min_value': 'Price must be greater than 0.'
        }
    )
    shipment_charge = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        required=False,
        default=Decimal('0.00'),
        min_value=Decimal('0.00'),
        error_messages={
            'min_value': 'Shipment charge cannot be negative.'
        }
    )

    class Meta:
        model = Product
        fields = [
            'id',
            'category',
            'category_name',
            'name',
            'brand',
            'model',
            'description',
            'price',
            'shipment_charge',
            'condition',
            'warranty',
            'status',
            'reserved_until',
            'specifications',
            'specification_history',
            'images',
            'video',
            'created_at',
            'updated_at'
        ]
        read_only_fields = [
            'id',
            'specification_history',
            'created_at',
            'updated_at'
        ]

    def validate_name(self, value):
        name = (value or '').strip()
        if not name:
            raise serializers.ValidationError('Product name cannot be blank.')
        if len(name) > 200:
            raise serializers.ValidationError('Product name cannot exceed 200 characters.')
        return name

    def validate_brand(self, value):
        brand = (value or '').strip()
        if not brand:
            raise serializers.ValidationError('Brand cannot be blank.')
        if len(brand) > 100:
            raise serializers.ValidationError('Brand cannot exceed 100 characters.')
        return brand

    def validate_model(self, value):
        model = (value or '').strip()
        if not model:
            raise serializers.ValidationError('Model cannot be blank.')
        if len(model) > 100:
            raise serializers.ValidationError('Model cannot exceed 100 characters.')
        return model

    def validate_description(self, value):
        description = (value or '').strip()
        if not description:
            raise serializers.ValidationError('Product description cannot be blank.')
        return description

    def validate_category(self, value):
        if not value:
            raise serializers.ValidationError('Please select a category.')
        if not value.is_active:
            raise serializers.ValidationError('Selected category is inactive.')
        return value

    def validate_warranty(self, value):
        if value is None:
            return None
        warranty = str(value).strip()
        if len(warranty) > 100:
            raise serializers.ValidationError('Warranty cannot exceed 100 characters.')
        return warranty or None

    def validate_specifications(self, value):
        if value in (None, ''):
            return {}
        if not isinstance(value, dict):
            raise serializers.ValidationError(
                'Specifications must be an object with text values.'
            )

        cleaned = {}
        for key, spec_value in value.items():
            key = str(key).strip()
            if not key:
                raise serializers.ValidationError(
                    'Specification names cannot be blank.'
                )
            if spec_value is None:
                spec_value = ''
            if isinstance(spec_value, bool) or isinstance(spec_value, (dict, list)):
                raise serializers.ValidationError(
                    'Specification values must be text or numbers.'
                )
            cleaned[key] = str(spec_value).strip()
        return cleaned

    def validate(self, attrs):
        category = attrs.get(
            'category',
            self.instance.category if self.instance else None
        )
        if category is None:
            return attrs

        category_changed = bool(
            self.instance and self.instance.category_id != category.id
        )
        specifications_provided = 'specifications' in attrs
        should_validate_specifications = (
            specifications_provided or category_changed or not self.instance
        )

        if not should_validate_specifications:
            return attrs

        submitted = attrs.get('specifications', {})
        category_specifications = list(category.specifications.all())
        definitions = [
            specification
            for specification in category_specifications
            if specification.is_active
        ]
        if category_specifications:
            allowed = {definition.slug: definition for definition in definitions}
            invalid_keys = []
            existing_values = (
                self.instance.specifications or {}
                if self.instance and not category_changed
                else {}
            )
            legacy_values = {
                key: value
                for key, value in existing_values.items()
                if key not in allowed
            }
            for key, value in submitted.items():
                if key not in allowed and legacy_values.get(key) != value:
                    invalid_keys.append(key)
            if invalid_keys:
                raise serializers.ValidationError({
                    'specifications': (
                        'Unknown specifications for this category: ' +
                        ', '.join(sorted(invalid_keys))
                    )
                })

            cleaned = {
                key: value
                for key, value in submitted.items()
                if key in allowed and value
            }
            if not category_changed:
                cleaned.update(legacy_values)

            missing = [
                definition.name
                for definition in definitions
                if definition.is_required and not cleaned.get(definition.slug)
            ]
            if missing:
                raise serializers.ValidationError({
                    'specifications': (
                        'Required specifications: ' + ', '.join(missing)
                    )
                })

            for key, value in cleaned.items():
                definition = allowed.get(key)
                if definition is None:
                    continue
                if definition.field_type == 'number':
                    try:
                        number = Decimal(value)
                    except (InvalidOperation, TypeError):
                        raise serializers.ValidationError({
                            'specifications': {
                                key: 'Enter a valid number.'
                            }
                        })
                    if not number.is_finite():
                        raise serializers.ValidationError({
                            'specifications': {
                                key: 'Enter a valid number.'
                            }
                        })
                elif (
                    definition.field_type == 'dropdown' and
                    value not in definition.options
                ):
                    raise serializers.ValidationError({
                        'specifications': {
                            key: 'Select one of the configured options.'
                        }
                    })
            attrs['specifications'] = cleaned or None
        else:
            attrs['specifications'] = {
                key: value for key, value in submitted.items() if value
            } or None
            if category_changed and attrs['specifications']:
                raise serializers.ValidationError({
                    'specifications': (
                        'This category has no configured specifications. '
                        'Clear the submitted values to change category.'
                    )
                })

        return attrs

    def update(self, instance, validated_data):
        next_category = validated_data.get('category', instance.category)
        if next_category.pk != instance.category_id:
            old_values = instance.specifications or {}
            if old_values:
                history = list(instance.specification_history or [])
                history.append({
                    'category_id': instance.category_id,
                    'category_name': instance.category.name,
                    'specifications': old_values,
                })
                validated_data['specification_history'] = history
        return super().update(instance, validated_data)
