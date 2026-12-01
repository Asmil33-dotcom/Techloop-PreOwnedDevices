from django.db import IntegrityError, transaction
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.products.models import Product
from .models import WishlistItem
from .serializers import WishlistItemSerializer


class WishlistListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = WishlistItemSerializer

    def get_queryset(self):
        return WishlistItem.objects.filter(user=self.request.user).select_related(
            'product',
            'product__category'
        ).prefetch_related('product__images')

    def create(self, request, *args, **kwargs):
        product_id = request.data.get('product_id')
        if not product_id:
            return Response(
                {'product_id': 'This field is required.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            product = Product.objects.get(pk=product_id)
        except Product.DoesNotExist:
            return Response(
                {'product_id': 'Product not found.'},
                status=status.HTTP_404_NOT_FOUND
            )

        try:
            with transaction.atomic():
                item, created = WishlistItem.objects.get_or_create(
                    user=request.user,
                    product=product
                )
        except IntegrityError:
            item = WishlistItem.objects.get(user=request.user, product=product)
            created = False

        item = self.get_queryset().get(pk=item.pk)
        serializer = self.get_serializer(item)
        return Response(
            serializer.data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK
        )


class WishlistItemDeleteView(generics.DestroyAPIView):
    permission_classes = [IsAuthenticated]
    lookup_url_kwarg = 'product_id'

    def get_object(self):
        return generics.get_object_or_404(
            WishlistItem,
            user=self.request.user,
            product_id=self.kwargs[self.lookup_url_kwarg]
        )
