from django.urls import path

from .views import (
    AddressListCreateView,
    AddressDetailView,
    SetDefaultAddressView,
)

urlpatterns = [

    # Add address / List addresses
    path(
        '',
        AddressListCreateView.as_view(),
        name='address-list-create'
    ),

    # View / Update / Delete single address
    path(
        '<int:pk>/',
        AddressDetailView.as_view(),
        name='address-detail'
    ),

    # Set default address
    path(
        '<int:pk>/set-default/',
        SetDefaultAddressView.as_view(),
        name='set-default-address'
    ),

]