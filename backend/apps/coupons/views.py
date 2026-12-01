from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.response import Response
from apps.accounts.permissions import IsStoreAdmin
from .models import Coupon, CouponBarSetting
from .serializers import CouponBarSettingSerializer, CouponSerializer

class CouponViewSet(viewsets.ModelViewSet):
    queryset = Coupon.objects.all()
    serializer_class = CouponSerializer

    def get_permissions(self):
        if self.action == 'active':
            return [AllowAny()]
        if self.action == 'bar_settings':
            if self.request.method in ['GET', 'HEAD', 'OPTIONS']:
                return [AllowAny()]
            return [IsStoreAdmin()]
        if self.request.method in ['GET', 'HEAD', 'OPTIONS']:
            return [IsAuthenticated()]
        return [IsStoreAdmin()]

    @action(
        detail=False,
        methods=['get'],
        permission_classes=[AllowAny],
        url_path='active'
    )
    def active(self, request):
        bar_setting = CouponBarSetting.objects.filter(pk=1).only('enabled').first()
        if bar_setting is not None and not bar_setting.enabled:
            return Response([])

        coupons = self.get_queryset().filter(active=True).order_by('created_at')
        serializer = self.get_serializer(coupons, many=True)
        return Response(serializer.data)

    @action(
        detail=False,
        methods=['get', 'patch'],
        url_path='bar-settings'
    )
    def bar_settings(self, request):
        if request.method == 'GET':
            setting = CouponBarSetting.objects.filter(pk=1).first()
            return Response(
                CouponBarSettingSerializer(setting).data
                if setting
                else {'enabled': True}
            )

        setting, _ = CouponBarSetting.objects.get_or_create(pk=1)
        serializer = CouponBarSettingSerializer(
            setting,
            data=request.data,
            partial=True
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)
