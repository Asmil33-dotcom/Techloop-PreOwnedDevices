from django.db import transaction
from django.shortcuts import get_object_or_404

from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView
from rest_framework.response import Response

from .models import Address
from .serializers import AddressSerializer


# 1. ADD ADDRESS + LIST ADDRESSES

class AddressListCreateView(generics.ListCreateAPIView):

    serializer_class = AddressSerializer

    permission_classes = [IsAuthenticated]

    def get_queryset(self):

        return Address.objects.filter(
            user=self.request.user
        ).order_by('-is_default', '-created_at')

    def perform_create(self, serializer):

        user = self.request.user

        is_default = serializer.validated_data.get(
            'is_default', False
        )

        # First address becomes default automatically
        if not Address.objects.filter(user=user).exists():
            is_default = True

        # Only one default address per user
        if is_default:
            Address.objects.filter(
                user=user,
                is_default=True
            ).update(is_default=False)

        serializer.save(
            user=user,
            is_default=is_default
        )


# 2. VIEW + UPDATE + DELETE SINGLE ADDRESS

class AddressDetailView(generics.RetrieveUpdateDestroyAPIView):

    serializer_class = AddressSerializer

    permission_classes = [IsAuthenticated]

    def get_queryset(self):

        return Address.objects.filter(
            user=self.request.user
        )

    @transaction.atomic
    def perform_update(self, serializer):

        if serializer.validated_data.get('is_default') is True:

            Address.objects.filter(
                user=self.request.user,
                is_default=True
            ).exclude(
                id=self.get_object().id
            ).update(is_default=False)

        serializer.save()

    @transaction.atomic
    def perform_destroy(self, instance):

        user = self.request.user

        was_default = instance.is_default

        instance.delete()

        # Promote another address if default was deleted
        if was_default:

            next_address = Address.objects.filter(
                user=user
            ).order_by('-created_at').first()

            if next_address:
                next_address.is_default = True
                next_address.save(update_fields=['is_default'])


# 3. SET DEFAULT ADDRESS

class SetDefaultAddressView(APIView):

    permission_classes = [IsAuthenticated]

    def patch(self, request, pk):

        address = get_object_or_404(
            Address,
            pk=pk,
            user=request.user
        )

        with transaction.atomic():

            Address.objects.filter(
                user=request.user,
                is_default=True
            ).update(is_default=False)

            address.is_default = True

            address.save(update_fields=['is_default'])

        return Response(
            {
                'message': 'Default address updated.',
                'address_id': address.id
            },
            status=status.HTTP_200_OK
        )
        