from django.db.models import Q
from django.db import transaction
from django.utils import timezone
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import APIException
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework import status
from config.image_validators import validate_image_file
from django.core.exceptions import ValidationError as DjangoValidationError

from apps.accounts.permissions import IsCustomer, IsStoreAdmin, is_store_admin_user
from apps.cart.services import add_combo_offer, release_combo_offer

from .models import ComboOffer, ComboOfferImage
from .serializers import ComboOfferImageSerializer, ComboOfferSerializer


class ComboOfferViewSet(viewsets.ModelViewSet):
    serializer_class = ComboOfferSerializer
    queryset = ComboOffer.objects.all().order_by('pk')
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def paginate_queryset(self, queryset):
        user = self.request.user
        if not is_store_admin_user(user):
            return None
        return super().paginate_queryset(queryset)

    def get_permissions(self):
        if self.action in ('reserve', 'release'):
            return [IsCustomer()]
        if self.request.method in ['GET', 'HEAD', 'OPTIONS']:
            return [AllowAny()]
        return [IsStoreAdmin()]

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        uploaded_files = request.FILES.getlist('images')
        legacy_image = request.FILES.get('image')
        if legacy_image and not uploaded_files:
            uploaded_files = [legacy_image]

        for uploaded_file in uploaded_files:
            try:
                validate_image_file(uploaded_file)
            except DjangoValidationError as error:
                return Response(
                    {'message': error.messages},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        self.perform_update(serializer)
        offer = serializer.instance

        for index, uploaded_file in enumerate(uploaded_files):
            has_primary = offer.images.filter(is_primary=True).exists()
            combo_image = ComboOfferImage.objects.create(
                combo_offer=offer,
                image=uploaded_file,
                is_primary=not has_primary and index == 0,
            )
            if combo_image.is_primary:
                offer.image = combo_image.image
                offer.save(update_fields=['image'])

        output = self.get_serializer(offer)
        return Response(output.data)

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        uploaded_files = request.FILES.getlist('images')
        if not uploaded_files:
            legacy_image = request.FILES.get('image')
            if legacy_image:
                uploaded_files = [legacy_image]

        for uploaded_file in uploaded_files:
            try:
                validate_image_file(uploaded_file)
            except DjangoValidationError as error:
                return Response(
                    {'message': error.messages},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        offer = serializer.save()

        for index, uploaded_file in enumerate(uploaded_files):
            combo_image = ComboOfferImage.objects.create(
                combo_offer=offer,
                image=uploaded_file,
                is_primary=index == 0,
            )
            if index == 0:
                offer.image = combo_image.image
                offer.save(update_fields=['image'])

        output = self.get_serializer(offer)
        headers = self.get_success_headers(output.data)
        return Response(output.data, status=status.HTTP_201_CREATED, headers=headers)

    def get_queryset(self):
        now = timezone.now()
        expired_reservations = ComboOffer.objects.filter(
            reserved_until__isnull=False,
            reserved_until__lte=now
        )
        expired_reservations.filter(status='archived').update(
            status='active',
            reserved_until=None,
            reserved_by=None
        )
        expired_reservations.exclude(status='archived').update(
            reserved_until=None,
            reserved_by=None
        )

        queryset = ComboOffer.objects.all().order_by('pk')
        user = self.request.user
        is_store_admin = is_store_admin_user(user)
        is_admin_inventory_request = (
            self.request.query_params.get('admin_view') == 'true' and
            is_store_admin
        )
        is_admin_mutation_request = (
            is_store_admin and
            self.action in ('update', 'partial_update', 'destroy', 'upload_images', 'delete_image')
        )
        if is_admin_inventory_request or is_admin_mutation_request:
            return queryset

        if self.action == 'release':
            return queryset.filter(Q(status='active') | Q(reserved_by=user))

        if self.action == 'reserve':
            return queryset.filter(
                Q(status='active') | Q(reserved_until__gt=now)
            )

        queryset = queryset.filter(status='active')
        if user.is_authenticated:
            queryset = queryset.filter(
                Q(reserved_until__isnull=True) | Q(reserved_by=user)
            )
        else:
            queryset = queryset.filter(reserved_until__isnull=True)
        return queryset

    def perform_update(self, serializer):
        if 'status' in serializer.validated_data:
            serializer.save(reserved_until=None, reserved_by=None)
            return
        serializer.save()

    def perform_destroy(self, instance):
        if instance.image:
            try:
                instance.image.delete(save=False)
            except Exception:
                pass
        instance.delete()

    @action(detail=True, methods=['post'], url_path='images')
    def upload_images(self, request, pk=None):
        offer = self.get_object()
        uploaded_files = request.FILES.getlist('images')
        if not uploaded_files:
            return Response({'message': 'Select at least one image.'}, status=status.HTTP_400_BAD_REQUEST)

        created = []
        for uploaded_file in uploaded_files:
            try:
                validate_image_file(uploaded_file)
            except DjangoValidationError as error:
                return Response({'message': error.messages}, status=status.HTTP_400_BAD_REQUEST)
            has_primary = offer.images.filter(is_primary=True).exists()
            combo_image = ComboOfferImage.objects.create(
                combo_offer=offer,
                image=uploaded_file,
                is_primary=not has_primary and not created,
            )
            if combo_image.is_primary:
                offer.image = combo_image.image
                offer.save(update_fields=['image'])
            created.append(combo_image)

        serializer = self.get_serializer(offer)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['patch', 'delete'], url_path='images/(?P<image_id>[^/.]+)')
    def delete_image(self, request, pk=None, image_id=None):
        offer = self.get_object()
        image = offer.images.filter(pk=image_id).first()
        if not image:
            return Response({'message': 'Image not found.'}, status=status.HTTP_404_NOT_FOUND)
        if request.method == 'PATCH':
            if request.data.get('is_primary') in (True, 'true', '1', 1):
                offer.images.update(is_primary=False)
                image.is_primary = True
                image.save(update_fields=['is_primary'])
                offer.image = image.image
                offer.save(update_fields=['image'])
                return Response(ComboOfferImageSerializer(image, context={'request': request}).data)
        if request.method != 'DELETE':
            return Response({'message': 'Unsupported image action.'}, status=status.HTTP_400_BAD_REQUEST)
        was_primary = image.is_primary
        image.delete()
        remaining = offer.images.first()
        if was_primary and remaining:
            remaining.is_primary = True
            remaining.save(update_fields=['is_primary'])
            offer.image = remaining.image
            offer.save(update_fields=['image'])
        elif not remaining:
            offer.image = None
            offer.save(update_fields=['image'])
        return Response({'message': 'Image deleted.'})

    @action(detail=True, methods=['post'], url_path='reserve')
    def reserve(self, request, pk=None):
        try:
            item, _, _ = add_combo_offer(request.user, pk)
        except APIException as error:
            return Response(
                {'message': str(error.detail)},
                status=error.status_code
            )
        return Response({
            'message': 'Combo offer reserved for 10 minutes.',
            'reserved_until': item.combo_offer.reserved_until,
        })

    @action(detail=True, methods=['post'], url_path='release')
    def release(self, request, pk=None):
        try:
            release_combo_offer(request.user, pk)
        except APIException as error:
            return Response(
                {'message': str(error.detail)},
                status=error.status_code
            )
        return Response({'message': 'Combo offer reservation released.'})
