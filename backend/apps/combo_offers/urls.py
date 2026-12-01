from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import ComboOfferViewSet

router = DefaultRouter()
router.register('combo-offers', ComboOfferViewSet, basename='combo-offers')

urlpatterns = [
    path('', include(router.urls)),
]
