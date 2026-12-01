from rest_framework import serializers

from apps.products.serializers import ProductSerializer

from .models import Cart, CartItem


class CartItemSerializer(serializers.ModelSerializer):
    product = serializers.SerializerMethodField()
    reservation_valid = serializers.SerializerMethodField()

    class Meta:
        model = CartItem
        fields = ['id', 'product', 'reservation_valid']

    def get_product(self, item):
        if item.product_id:
            return ProductSerializer(
                item.product,
                context=self.context
            ).data

        offer = item.combo_offer
        image = None
        if offer.image:
            image = offer.image.url
            request = self.context.get('request')
            if request:
                image = request.build_absolute_uri(image)

        return {
            'id': f'combo-offer-{offer.pk}',
            'name': offer.title,
            'brand': 'Combo offer',
            'model': '',
            'price': str(offer.offer_price),
            'reserved_until': offer.reserved_until,
            'images': [{'image': image, 'is_primary': True}] if image else [],
        }

    def get_reservation_valid(self, item):
        target = item.product or item.combo_offer
        return bool(
            target.reserved_by_id == item.cart.user_id and
            target.reserved_until and
            target.reserved_until > self.context['now']
        )


class CartSerializer(serializers.ModelSerializer):
    items = serializers.SerializerMethodField()

    class Meta:
        model = Cart
        fields = ['items']

    def get_items(self, cart):
        from django.utils import timezone
        now = self.context.get('now') or timezone.now()
        items = list(cart.items.all())
        valid_items = []
        for item in items:
            target = item.product or item.combo_offer
            if (
                target and
                target.reserved_by_id == cart.user_id and
                target.reserved_until and
                target.reserved_until > now
            ):
                valid_items.append(item)
            else:
                item.delete()
        return CartItemSerializer(valid_items, many=True, context=self.context).data


class CartItemCreateSerializer(serializers.Serializer):
    product_id = serializers.IntegerField(required=False, min_value=1)
    combo_offer_id = serializers.IntegerField(required=False, min_value=1)

    def validate(self, attrs):
        if ('product_id' in attrs) == ('combo_offer_id' in attrs):
            raise serializers.ValidationError(
                'Provide exactly one of product_id or combo_offer_id.'
            )
        return attrs
