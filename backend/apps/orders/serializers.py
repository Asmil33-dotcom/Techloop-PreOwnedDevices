from rest_framework import serializers
from apps.addresses.serializers import AddressSerializer
from apps.cart.models import CartItem
from django.utils import timezone
from .models import Order, OrderItem, OrderCancellation, OrderReturn


class OrderCancellationSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderCancellation
        fields = ['reason', 'created_at']


class OrderReturnSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderReturn
        fields = ['reason', 'admin_comment', 'status', 'created_at', 'updated_at']


class OrderItemSerializer(serializers.ModelSerializer):

    product_name = serializers.SerializerMethodField()
    combo_offer_title = serializers.SerializerMethodField()
    product_image = serializers.SerializerMethodField()

    class Meta:
        model = OrderItem
        fields = [
            'id', 'product', 'product_name', 'product_image',
            'combo_offer', 'combo_offer_title', 'price',
            'shipment_charge'
        ]

    def get_product_name(self, obj):
        if obj.product:
            return obj.product.name
        return obj.product_name_snapshot or 'Product'

    def get_product_image(self, obj):
        image_url = None

        if obj.product and obj.product.images.exists():
            primary = obj.product.images.filter(is_primary=True).first()
            image_file = primary or obj.product.images.first()
            image_url = image_file.image.url
        elif obj.combo_offer and obj.combo_offer.image:
            image_url = obj.combo_offer.image.url

        if image_url is None:
            return None

        request = self.context.get('request')
        if request is not None:
            return request.build_absolute_uri(image_url)
        return image_url

    def get_combo_offer_title(self, obj):
        if obj.combo_offer:
            return obj.combo_offer.title
        return obj.combo_offer_title_snapshot or 'Combo offer'


class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    address_details = AddressSerializer(source='address', read_only=True)
    cancellation = OrderCancellationSerializer(read_only=True)
    return_request = OrderReturnSerializer(read_only=True)
    retry_available = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            'id',
            'address',
            'address_details',
            'items',
            'total_amount',
            'shipment_charge',
            'carrier_name',
            'tracking_number',
            'tracking_url',
            'estimated_delivery_date',
            'status',
            'payment_method',
            'payment_status',
            'razorpay_order_id',
            'created_at',
            'cancellation',
            'return_request',
            'retry_available',
        ]
        read_only_fields = [
            'id',
            'total_amount',
            'shipment_charge',
            'carrier_name',
            'tracking_number',
            'tracking_url',
            'estimated_delivery_date',
            'status',
            'payment_status',
            'razorpay_order_id',
            'created_at',
            'cancellation',
            'return_request',
        ]

    def get_retry_available(self, order):
        if order.payment_status != 'failed':
            return False

        now = timezone.now()
        cart_items = CartItem.objects.filter(
            cart__user=order.user
        ).select_related('product', 'combo_offer')

        order_items = order.items.all()
        if not order_items.exists():
            return False

        for item in order_items:
            if item.product_id:
                cart_item = next(
                    (entry for entry in cart_items if entry.product_id == item.product_id),
                    None,
                )
                if not cart_item:
                    return False
                if item.product.status not in ('active', 'archived'):
                    return False
                if (
                    item.product.status == 'archived'
                    and (
                        item.product.reserved_by_id != order.user_id
                        or not item.product.reserved_until
                        or item.product.reserved_until <= now
                    )
                ):
                    return False
            elif item.combo_offer_id:
                cart_item = next(
                    (entry for entry in cart_items if entry.combo_offer_id == item.combo_offer_id),
                    None,
                )
                if not cart_item:
                    return False
                if item.combo_offer.status not in ('active', 'archived'):
                    return False
                if (
                    item.combo_offer.status == 'archived'
                    and (
                        item.combo_offer.reserved_by_id != order.user_id
                        or not item.combo_offer.reserved_until
                        or item.combo_offer.reserved_until <= now
                    )
                ):
                    return False
            else:
                return False

        return True


class AdminOrderTrackingSerializer(serializers.ModelSerializer):
    class Meta:
        model = Order
        fields = [
            'carrier_name',
            'tracking_number',
            'tracking_url',
            'estimated_delivery_date',
        ]


class AdminOrderSerializer(OrderSerializer):
    customer_name = serializers.SerializerMethodField()
    customer_email = serializers.EmailField(source='user.email', read_only=True)
    customer_phone = serializers.CharField(source='user.phone', read_only=True)

    class Meta(OrderSerializer.Meta):
        fields = OrderSerializer.Meta.fields + [
            'customer_name',
            'customer_email',
            'customer_phone',
        ]

    def get_customer_name(self, order):
        return order.user.get_full_name() or order.user.username
