from rest_framework import serializers
from .models import Address


class AddressSerializer(serializers.ModelSerializer):

    user_id = serializers.IntegerField(
        source='user.id',
        read_only=True
    )

    class Meta:

        model = Address

        fields = [
            'id',
            'user_id',
            'full_name',
            'phone',
            'address_line1',
            'address_line2',
            'landmark',
            'city',
            'district',
            'state',
            'pincode',
            'address_type',
            'is_default',
            'created_at',
            'updated_at',
        ]

        read_only_fields = [
            'id',
            'user_id',
            'created_at',
            'updated_at',
        ]

    def validate_pincode(self, value):

        if not value.isdigit():
            raise serializers.ValidationError(
                "Enter numbers only for the PIN code."
            )

        if len(value) != 6:
            raise serializers.ValidationError(
                "Enter a 6-digit PIN code."
            )

        return value

    def validate_phone(self, value):

        if not value.isdigit():
            raise serializers.ValidationError(
                "Enter numbers only for the phone number."
            )

        if len(value) < 10 or len(value) > 15:
            raise serializers.ValidationError(
                "Enter a phone number with 10 to 15 digits."
            )

        return value