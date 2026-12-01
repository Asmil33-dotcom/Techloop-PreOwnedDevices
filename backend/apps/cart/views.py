from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Cart
from .serializers import (
    CartItemCreateSerializer,
    CartItemSerializer,
    CartSerializer,
)
from .services import (
    add_combo_offer,
    add_product,
    release_expired_reservations,
    remove_cart_item,
)


class CartView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        release_expired_reservations(request.user)
        cart, _ = Cart.objects.get_or_create(user=request.user)
        cart = Cart.objects.prefetch_related(
            'items__product__images',
            'items__combo_offer'
        ).get(pk=cart.pk)
        data = CartSerializer(
            cart,
            context={'request': request, 'now': timezone.now()}
        ).data
        return Response(data)


class CartItemCollectionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        input_serializer = CartItemCreateSerializer(data=request.data)
        input_serializer.is_valid(raise_exception=True)
        if 'product_id' in input_serializer.validated_data:
            item, created, renewed = add_product(
                request.user,
                input_serializer.validated_data['product_id']
            )
        else:
            item, created, renewed = add_combo_offer(
                request.user,
                input_serializer.validated_data['combo_offer_id']
            )

        data = CartItemSerializer(
            item,
            context={'request': request, 'now': timezone.now()}
        ).data
        return Response(
            {'item': data, 'created': created, 'renewed': renewed},
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK
        )


class CartItemDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        if not remove_cart_item(request.user, pk):
            return Response(status=status.HTTP_404_NOT_FOUND)
        return Response(status=status.HTTP_204_NO_CONTENT)
