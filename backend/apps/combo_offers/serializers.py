from decimal import Decimal

from rest_framework import serializers

from .models import ComboOffer, ComboOfferImage


class ComboOfferImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ComboOfferImage
        fields = ['id', 'image', 'is_primary']


class ComboOfferSerializer(serializers.ModelSerializer):
    images = ComboOfferImageSerializer(many=True, read_only=True)
    original_price = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        min_value=Decimal('0.01'),
        error_messages={
            'min_value': 'Original price must be greater than 0.'
        }
    )
    offer_price = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        min_value=Decimal('0.01'),
        error_messages={
            'min_value': 'Offer price must be greater than 0.'
        }
    )

    class Meta:
        model = ComboOffer
        fields = [
            'id',
            'title',
            'description',
            'original_price',
            'offer_price',
            'image',
            'images',
            'status',
            'reserved_until',
            'created_at',
            'updated_at'
        ]
        read_only_fields = ['id', 'image', 'images', 'reserved_until', 'created_at', 'updated_at']

    def validate_title(self, value):
        title = (value or '').strip()
        if not title:
            raise serializers.ValidationError('Offer title cannot be blank.')
        if len(title) > 200:
            raise serializers.ValidationError('Offer title cannot exceed 200 characters.')
        return title

    def validate_description(self, value):
        description = (value or '').strip()
        if not description:
            raise serializers.ValidationError('Offer description cannot be blank.')
        return description

    def validate(self, attrs):
        original_price = attrs.get(
            'original_price',
            getattr(self.instance, 'original_price', None)
        )
        offer_price = attrs.get(
            'offer_price',
            getattr(self.instance, 'offer_price', None)
        )
        if (
            original_price is not None
            and offer_price is not None
            and offer_price >= original_price
        ):
            raise serializers.ValidationError({
                'offer_price': (
                    'The offer price must be lower than the original price.'
                )
            })
        return attrs
