from django.contrib import admin
from django.urls import path, include
from rest_framework_simplejwt.views import TokenRefreshView, TokenBlacklistView
from apps.accounts.views import CustomTokenObtainPairView

admin.site.site_header = 'TechLoop Administration'
admin.site.site_title = 'TechLoop Admin'
admin.site.index_title = 'Store management'

urlpatterns = [
    path('django-admin/', admin.site.urls),
    # Catalog resources
    path('api/', include('apps.products.urls')),
    path('api/', include('apps.combo_offers.urls')),
    # Accounts
    path('api/accounts/', include('apps.accounts.urls')),
    # Profiles 
    path('api/profiles/', include('apps.profiles.urls')),
    # Addresses
    path('api/addresses/', include('apps.addresses.urls')),
    # Cart
    path('api/cart/', include('apps.cart.urls')),
    path('api/wallets/', include('apps.wallets.urls')),
    # Custom admin analytics
    path('api/orders/', include('apps.orders.urls')),
    # Wishlist
    path('api/wishlist/', include('apps.wishlist.urls')),
    # Reviews
    path('api/reviews/', include('apps.reviews.urls')),
    # Coupons
    path('api/coupons/', include('apps.coupons.urls')),
    # Contact messages
    path('api/contact-messages/', include('apps.contact_messages.urls')),
    path('api/faqs/', include('apps.faqs.urls')),
    # JWT Authentication
    path(
        'api/token/',
        CustomTokenObtainPairView.as_view(),
        name='token_obtain_pair'
    ),
    path(
        'api/token/refresh/',
        TokenRefreshView.as_view(),
        name='token_refresh'
    ),
    path(
        'api/token/blacklist/',
        TokenBlacklistView.as_view(),
        name='token_blacklist'
    ),
]
