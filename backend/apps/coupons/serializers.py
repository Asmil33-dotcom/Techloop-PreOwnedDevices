from rest_framework import serializers
from .models import Coupon, CouponBarSetting

class CouponSerializer(serializers.ModelSerializer):
    class Meta:
        model = Coupon
        fields = '__all__'


class CouponBarSettingSerializer(serializers.ModelSerializer):
    class Meta:
        model = CouponBarSetting
        fields = ('enabled',)
