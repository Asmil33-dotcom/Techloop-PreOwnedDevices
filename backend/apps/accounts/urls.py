from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    RegisterView,
    MyAccountView,
    ChangePasswordView,
    SendOTPView,
    VerifyOTPView,
    ForgotPasswordView,
    ResetPasswordView,
    GoogleLoginView,
    LogoutView,
)
from .admin_views import AdminCustomerViewSet

router = DefaultRouter()
router.register('admin/customers', AdminCustomerViewSet, basename='admin-customers')

urlpatterns = [
    path('', include(router.urls)),
    path('register/', RegisterView.as_view()),
    path('google/', GoogleLoginView.as_view(), name='google-login'),
    path('me/', MyAccountView.as_view()),
    path('change-password/', ChangePasswordView.as_view()),
    path('send-otp/', SendOTPView.as_view(), name='send-otp'),
    path('verify-otp/', VerifyOTPView.as_view(), name='verify-otp'),
    path('forgot-password/', ForgotPasswordView.as_view(), name='forgot-password'),
    path('reset-password/', ResetPasswordView.as_view(), name='reset-password'),
    path('logout/', LogoutView.as_view(), name='logout'),
]