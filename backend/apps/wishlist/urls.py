from django.urls import path

from .views import WishlistItemDeleteView, WishlistListCreateView


urlpatterns = [
    path('', WishlistListCreateView.as_view(), name='wishlist-list-create'),
    path('<int:product_id>/', WishlistItemDeleteView.as_view(), name='wishlist-item-delete'),
]
