from django.urls import path

from .views import (
    CreateProfileView,
    MyProfileView
)

urlpatterns = [

    path(
        '',
        CreateProfileView.as_view(),
        name='create-profile'
    ),

    path(
        'me/',
        MyProfileView.as_view(),
        name='my-profile'
    ),

]