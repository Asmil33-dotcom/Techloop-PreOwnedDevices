from decimal import Decimal

from rest_framework import serializers

from .models import Category, Product, ProductImage


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = '__all__'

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
            'images',
            'video',
            'created_at',
            'updated_at'
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']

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
            return None
        if not isinstance(value, dict):
            raise serializers.ValidationError(
                'Specifications must be an object with text values.'
            )
        cleaned = {
            str(key).strip(): str(spec_value).strip()
            for key, spec_value in value.items()
            if str(key).strip() and str(spec_value).strip()
        }
        return cleaned or None
