from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from apps.accounts.models import User
from apps.accounts.admin_serializers import AdminCustomerSerializer
from apps.accounts.permissions import IsStoreAdmin
from rest_framework.filters import SearchFilter, OrderingFilter
from rest_framework.exceptions import ValidationError
from django.db.models import Q

class AdminCustomerViewSet(viewsets.ModelViewSet):
    queryset = User.objects.all().order_by('-created_at')
    serializer_class = AdminCustomerSerializer
    permission_classes = [IsStoreAdmin]
    filter_backends = [SearchFilter, OrderingFilter]
    search_fields = ['username', 'email', 'phone']
    ordering_fields = ['created_at', 'username', 'email']

    def get_queryset(self):
        user_type = self.request.query_params.get('type', 'customer')
        if user_type == 'admin':
            queryset = User.objects.filter(
                Q(role='admin') | Q(is_staff=True) | Q(is_superuser=True)
            ).distinct()
        else:
            queryset = User.objects.exclude(
                Q(role='admin') | Q(is_staff=True) | Q(is_superuser=True)
            )

        status_filter = self.request.query_params.get('status')
        if status_filter == 'active':
            queryset = queryset.filter(is_active=True)
        elif status_filter == 'blocked':
            queryset = queryset.filter(is_active=False)
        elif status_filter:
            raise ValidationError({'status': 'Choose active or blocked.'})

        return queryset.order_by('-created_at')

    @action(detail=True, methods=['post'])
    def toggle_block(self, request, pk=None):
        user = self.get_object()

        if user == request.user:
            return Response(
                {'message': 'You cannot block your own account.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        user.is_active = not user.is_active
        user.save(update_fields=['is_active'])
        return Response({'is_active': user.is_active}, status=status.HTTP_200_OK)
