from rest_framework import permissions, viewsets
from apps.accounts.permissions import IsStoreAdmin
from .models import FAQ
from .serializers import FAQSerializer


class FAQViewSet(viewsets.ModelViewSet):
    queryset = FAQ.objects.all()
    serializer_class = FAQSerializer

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [permissions.AllowAny()]
        return [IsStoreAdmin()]

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.action in ('list', 'retrieve') and not (
            getattr(self.request.user, 'is_staff', False)
            or getattr(self.request.user, 'role', None) == 'admin'
        ):
            queryset = queryset.filter(is_active=True)

        category = self.request.query_params.get('category', '').strip()
        search = self.request.query_params.get('search', '').strip()
        if category:
            queryset = queryset.filter(category__iexact=category)
        if search:
            queryset = queryset.filter(question__icontains=search)
        return queryset
