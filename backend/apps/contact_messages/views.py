from django.db.models import Q
from rest_framework import permissions, viewsets
from apps.accounts.permissions import IsCustomer, IsStoreAdmin
from .models import ContactMessage
from .serializers import ContactMessageSerializer


class ContactMessageViewSet(viewsets.ModelViewSet):
    queryset = ContactMessage.objects.all()
    serializer_class = ContactMessageSerializer

    def get_permissions(self):
        if self.action == 'create':
            if self.request.user.is_authenticated:
                return [IsCustomer()]
            return [permissions.AllowAny()]
        return [IsStoreAdmin()]

    def perform_create(self, serializer):
        serializer.save(status=ContactMessage.STATUS_NEW, admin_notes='')

    def get_queryset(self):
        queryset = super().get_queryset()
        if not getattr(self.request.user, 'is_staff', False) and getattr(self.request.user, 'role', None) != 'admin':
            return queryset.none()

        search = self.request.query_params.get('search', '').strip()
        status = self.request.query_params.get('status', '').strip()
        category = self.request.query_params.get('category', '').strip()

        if search:
            queryset = queryset.filter(
                Q(name__icontains=search)
                | Q(email__icontains=search)
                | Q(subject__icontains=search)
                | Q(order_number__icontains=search)
                | Q(message__icontains=search)
            )
        if status:
            queryset = queryset.filter(status=status)
        if category:
            queryset = queryset.filter(category=category)

        return queryset
