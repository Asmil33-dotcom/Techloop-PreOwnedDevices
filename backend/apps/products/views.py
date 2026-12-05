from decimal import Decimal, InvalidOperation

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.filters import OrderingFilter, SearchFilter
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.accounts.permissions import IsCustomer, IsStoreAdmin, is_store_admin_user
from apps.cart.services import add_product, release_product
from config.image_validators import validate_image_file
from config.video_validators import validate_video_file

from .models import Category, Product, ProductImage
from .serializers import (
    CategorySerializer,
    ProductImageSerializer,
    ProductSerializer,
)


def validate_uploaded_image(image):
    try:
        validate_image_file(image)
    except DjangoValidationError as error:
        raise ValidationError(error.messages) from error


def validate_uploaded_video(video):
    try:
        validate_video_file(video)
    except DjangoValidationError as error:
        raise ValidationError(error.messages) from error


class CategoryViewSet(viewsets.ModelViewSet):
    queryset = Category.objects.all()
    serializer_class = CategorySerializer

    def get_permissions(self):
        if self.request.method in ['GET', 'HEAD', 'OPTIONS']:
            return [AllowAny()]
        return [IsStoreAdmin()]

    def get_queryset(self):
        queryset = Category.objects.all()
        is_admin_inventory_request = (
            self.request.query_params.get('admin_view') == 'true' and
            is_store_admin_user(self.request.user)
        )
        is_admin_mutation_request = (
            is_store_admin_user(self.request.user) and
            self.action in ('update', 'partial_update', 'destroy')
        )
        if not (is_admin_inventory_request or is_admin_mutation_request):
            queryset = queryset.filter(is_active=True)
        return queryset


class ProductViewSet(viewsets.ModelViewSet):
    serializer_class = ProductSerializer
    filter_backends = [SearchFilter, OrderingFilter]
    search_fields = ['name', 'brand', 'model', 'description']
    ordering_fields = ['price', 'created_at']
    ordering = ['-created_at']

    def get_queryset(self):
        Product.objects.filter(
            status='archived',
            reserved_until__isnull=False,
            reserved_until__lte=timezone.now()
        ).update(status='active', reserved_until=None, reserved_by=None)

        queryset = Product.objects.select_related(
            'category'
        ).prefetch_related('images')

        user = self.request.user
        is_store_admin = is_store_admin_user(user)
        is_admin_inventory_request = (
            self.request.query_params.get('admin_view') == 'true' and
            is_store_admin
        )
        is_admin_media_request = (
            self.action in (
                'upload_images', 'manage_image',
                'upload_video', 'delete_video',
            ) and is_store_admin
        )
        is_admin_mutation_request = (
            self.action in ('update', 'partial_update', 'destroy') and
            is_store_admin
        )

        if (
            not is_admin_inventory_request
            and not is_admin_media_request
            and not is_admin_mutation_request
            and self.action != 'release'
        ):
            queryset = queryset.filter(status='active')

        category = self.request.query_params.get('category')
        if category:
            queryset = queryset.filter(category_id=category)

        if is_admin_inventory_request:
            for field in ('status', 'condition'):
                value = self.request.query_params.get(field)
                if value:
                    queryset = queryset.filter(**{field: value})

        for parameter, lookup in (
            ('min_price', 'price__gte'),
            ('max_price', 'price__lte'),
        ):
            value = self.request.query_params.get(parameter)
            if value:
                try:
                    price = Decimal(value)
                except InvalidOperation:
                    raise ValidationError({parameter: 'Enter a valid price.'})
                if not price.is_finite() or price < 0:
                    raise ValidationError({
                        parameter: 'Enter a non-negative price.'
                    })
                queryset = queryset.filter(**{lookup: price})

        return queryset

    def get_permissions(self):
        if self.action in ('reserve', 'release'):
            return [IsCustomer()]
        if self.request.method in ['GET', 'HEAD', 'OPTIONS']:
            return [AllowAny()]
        return [IsStoreAdmin()]

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    def perform_update(self, serializer):
        if 'status' in serializer.validated_data:
            serializer.save(reserved_until=None, reserved_by=None)
            return
        serializer.save()

    @action(detail=True, methods=['post'], url_path='reserve')
    def reserve(self, request, pk=None):
        try:
            item, _, _ = add_product(request.user, pk)
        except APIException as error:
            return Response(
                {'message': str(error.detail)},
                status=error.status_code
            )

        return Response({
            'message': 'Product reserved for 10 minutes.',
            'reserved_until': item.product.reserved_until,
        })

    @action(detail=True, methods=['post'], url_path='release')
    def release(self, request, pk=None):
        try:
            release_product(request.user, pk)
        except APIException as error:
            return Response(
                {'message': str(error.detail)},
                status=error.status_code
            )
        return Response({'message': 'Product reservation released.'})

    @action(
        detail=True,
        methods=['post'],
        url_path='upload-images',
        parser_classes=[MultiPartParser, FormParser]
    )
    def upload_images(self, request, pk=None):
        product = self.get_object()
        images = request.FILES.getlist('images')

        if not images:
            return Response(
                {'error': 'Please upload at least one image.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        for image in images:
            validate_uploaded_image(image)

        uploaded_images = []
        for index, image in enumerate(images):
            product_image = ProductImage.objects.create(
                product=product,
                image=image,
                is_primary=(
                    index == 0 and
                    not product.images.filter(is_primary=True).exists()
                )
            )
            uploaded_images.append(product_image)

        serializer = ProductImageSerializer(
            uploaded_images,
            many=True,
            context={'request': request}
        )
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(
        detail=True,
        methods=['patch', 'delete'],
        url_path=r'images/(?P<image_id>\d+)',
        parser_classes=[MultiPartParser, FormParser, JSONParser]
    )
    def manage_image(self, request, pk=None, image_id=None):
        product = self.get_object()
        product_image = get_object_or_404(
            product.images,
            pk=image_id
        )

        if request.method == 'DELETE':
            was_primary = product_image.is_primary
            product_image.delete()
            if was_primary:
                next_image = product.images.order_by('created_at', 'pk').first()
                if next_image:
                    next_image.is_primary = True
                    next_image.save(update_fields=['is_primary'])
            return Response(status=status.HTTP_204_NO_CONTENT)

        if request.data.get('is_primary') in (True, 'true', '1', 1):
            product.images.all().update(is_primary=False)
            product_image.is_primary = True
            product_image.save(update_fields=['is_primary'])
            serializer = ProductImageSerializer(
                product_image,
                context={'request': request}
            )
            return Response(serializer.data)

        image = request.FILES.get('image')
        if image is None:
            return Response(
                {'error': 'Please upload a replacement image or specify an action.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        validate_uploaded_image(image)
        product_image.image = image
        product_image.save(update_fields=['image'])
        serializer = ProductImageSerializer(
            product_image,
            context={'request': request}
        )
        return Response(serializer.data)

    @action(
        detail=True,
        methods=['post'],
        url_path='upload-video',
        parser_classes=[MultiPartParser, FormParser]
    )
    def upload_video(self, request, pk=None):
        product = self.get_object()
        video = request.FILES.get('video')

        if video is None:
            return Response(
                {'error': 'Please upload a video file.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        validate_uploaded_video(video)

        # Delete old video file if replacing
        if product.video:
            product.video.delete(save=False)

        product.video = video
        product.save(update_fields=['video'])

        serializer = ProductSerializer(product, context={'request': request})
        return Response(
            {'video': serializer.data['video']},
            status=status.HTTP_200_OK
        )

    @action(
        detail=True,
        methods=['delete'],
        url_path='delete-video'
    )
    def delete_video(self, request, pk=None):
        product = self.get_object()

        if not product.video:
            return Response(
                {'error': 'This product has no video.'},
                status=status.HTTP_404_NOT_FOUND
            )

        product.video.delete(save=False)
        product.video = None
        product.save(update_fields=['video'])
        return Response(status=status.HTTP_204_NO_CONTENT)
