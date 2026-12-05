from rest_framework import generics
from rest_framework import serializers
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from .serializers import (
    ChangePasswordSerializer,
    RegisterSerializer,
    UserDetailsSerializer,
    ForgotPasswordSerializer
)
from django.db import transaction
from django.utils import timezone
from django.contrib.auth.hashers import check_password
from .models import User, EmailOTP, PendingRegistration
from .serializers import (SendOTPSerializer,VerifyOTPSerializer,ResetPasswordOTPSerializer)
from .services import generate_and_send_otp, resend_registration_otp
from .permissions import IsCustomer
from rest_framework_simplejwt.views import TokenObtainPairView
from rest_framework_simplejwt.tokens import RefreshToken, TokenError
from .serializers import CustomTokenObtainPairSerializer, GoogleAuthorizationCodeSerializer
from .google_auth import authenticate_google_authorization_code, get_or_create_google_user

class RegisterView(generics.CreateAPIView):
    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]

class MyAccountView(generics.RetrieveUpdateAPIView):
    serializer_class = UserDetailsSerializer
    permission_classes = [IsAuthenticated]

    def get_permissions(self):
        if self.request.method in ('GET', 'HEAD', 'OPTIONS'):
            return [IsAuthenticated()]
        return [IsCustomer()]

    def get_object(self):
        return self.request.user

class ChangePasswordView(APIView):
    permission_classes = [IsAuthenticated]
    def post(self, request):
        serializer = ChangePasswordSerializer(
            data=request.data,
            context={'request': request}
        )
        if serializer.is_valid():
            serializer.save()
            return Response(
                {
                    'message': 'Your password has been changed.'
                },
                status=status.HTTP_200_OK
            )
        return Response(
            serializer.errors,
            status=status.HTTP_400_BAD_REQUEST
        )

class SendOTPView(APIView):
    def post(self, request):

        serializer = SendOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        email = serializer.validated_data['email'].strip().lower()
        purpose = serializer.validated_data['purpose']

        if purpose == 'email_verification':
            pending = PendingRegistration.objects.filter(email__iexact=email).first()
            if pending:
                try:
                    resend_registration_otp(pending)
                    return Response(
                        {"message": "We sent a code to your email."},
                        status=status.HTTP_200_OK
                    )
                except ValueError as error:
                    return Response(
                        {"message": str(error)},
                        status=status.HTTP_429_TOO_MANY_REQUESTS
                    )

            user = User.objects.filter(email__iexact=email).first()
            if not user:
                return Response(
                    {"message": "We couldn’t send a code. Check the email and try again."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            if user.is_email_verified:
                return Response(
                    {"message": "This email is already verified."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            try:
                generate_and_send_otp(user, purpose)
                return Response(
                    {"message": "We sent a code to your email."},
                    status=status.HTTP_200_OK
                )
            except ValueError as error:
                return Response(
                    {"message": str(error)},
                    status=status.HTTP_429_TOO_MANY_REQUESTS
                )

        user = User.objects.filter(email__iexact=email).first()

        if not user:
            return Response(
                {"message": "We couldn’t send a code. Check the email and try again."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if purpose == 'password_reset' and not user.is_active:
            return Response(
                {"message": "We couldn’t send a code. Check the email and try again."},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            generate_and_send_otp(user, purpose)
            return Response(
                {"message": "We sent a code to your email."},
                status=status.HTTP_200_OK
            )
        except ValueError as error:

            return Response(
                {"message": str(error)},
                status=status.HTTP_429_TOO_MANY_REQUESTS
            )
class ForgotPasswordView(APIView):
    def post(self, request):
        if not request.data.get('email'):
            return Response(
                {"message": "Enter your email address."},
                status=status.HTTP_400_BAD_REQUEST
            )
        serializer = ForgotPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data['email']
        user = User.objects.filter(
            email=email,
            is_active=True
        ).first()
        # Generic response prevents revealing registered emails
        if user:
            try:
                generate_and_send_otp(
                    user,
                    'password_reset'
                )
            except ValueError:
                pass
        return Response(
            {
                "message": (
                    "If an account matches this email, "
                    "we’ll send a reset code."
                )
            },
            status=status.HTTP_200_OK
        )

class VerifyOTPView(APIView):

    def post(self, request):
        serializer = VerifyOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data['email'].strip().lower()
        otp = serializer.validated_data['otp']
        purpose = serializer.validated_data['purpose']

        if purpose == 'email_verification':
            pending = PendingRegistration.objects.filter(email__iexact=email).first()
            if pending:
                if pending.expires_at <= timezone.now():
                    return Response(
                        {"message": "This code has expired. Request a new one."},
                        status=status.HTTP_400_BAD_REQUEST
                    )

                if pending.attempts >= 5:
                    return Response(
                        {"message": "Too many attempts. Request a new code."},
                        status=status.HTTP_400_BAD_REQUEST
                    )

                if not check_password(otp, pending.otp_hash):
                    pending.attempts += 1
                    pending.save(update_fields=['attempts'])
                    return Response(
                        {"message": "That code is incorrect."},
                        status=status.HTTP_400_BAD_REQUEST
                    )

                # Verified successfully! Now permanently store the user.
                with transaction.atomic():
                    if User.objects.filter(email__iexact=pending.email).exists():
                        pending.delete()
                        return Response(
                            {"message": "An account with this email already exists."},
                            status=status.HTTP_400_BAD_REQUEST
                        )
                    if User.objects.filter(username__iexact=pending.username).exists():
                        pending.delete()
                        return Response(
                            {"message": "An account with this username already exists."},
                            status=status.HTTP_400_BAD_REQUEST
                        )

                    user = User(
                        username=pending.username,
                        email=pending.email,
                        password=pending.password_hash,
                        role='customer',
                        is_email_verified=True,
                    )
                    user.save()
                    pending.delete()

                return Response(
                    {"message": "Code verified. Your account has been created."},
                    status=status.HTTP_200_OK
                )

        user = User.objects.filter(email=email).first()

        if not user:
            return Response(
                {"message": "That code is invalid."},
                status=status.HTTP_400_BAD_REQUEST
            )

        otp_record = EmailOTP.objects.filter(
            user=user,
            purpose=purpose,
            is_used=False
        ).order_by('-created_at').first()

        if not otp_record:

            return Response(
                {"message": "This code is invalid or has already been used."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if otp_record.expires_at <= timezone.now():

            otp_record.is_used = True
            otp_record.save(update_fields=['is_used'])

            return Response(
                {"message": "This code has expired. Request a new one."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if otp_record.attempts >= 5:

            otp_record.is_used = True
            otp_record.save(update_fields=['is_used'])

            return Response(
                {"message": "Too many attempts. Request a new code."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if not check_password(otp, otp_record.otp_hash):

            otp_record.attempts += 1

            if otp_record.attempts >= 5:
                otp_record.is_used = True

            otp_record.save(
                update_fields=['attempts', 'is_used']
            )

            return Response(
                {"message": "That code is incorrect."},
                status=status.HTTP_400_BAD_REQUEST
            )

        # OTP successfully verified
        otp_record.is_used = True
        otp_record.save(update_fields=['is_used'])

        if purpose == 'email_verification':
            user.is_email_verified = True
            user.save(update_fields=['is_email_verified'])

        return Response(
            {"message": "Code verified."},
            status=status.HTTP_200_OK
        )

class ResetPasswordView(APIView):

    def post(self, request):

        serializer = ResetPasswordOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        email = serializer.validated_data['email']
        otp = serializer.validated_data['otp']
        new_password = serializer.validated_data['new_password']

        user = User.objects.filter(
            email=email,
            is_active=True
        ).first()

        if not user:
            return Response(
                {"message": "The code or email is incorrect."},
                status=status.HTTP_400_BAD_REQUEST
            )

        otp_record = EmailOTP.objects.filter(
            user=user,
            purpose='password_reset',
            is_used=False
        ).order_by('-created_at').first()

        if not otp_record:
            return Response(
                {"message": "This code is invalid or has already been used."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if otp_record.expires_at <= timezone.now():

            otp_record.is_used = True
            otp_record.save(update_fields=['is_used'])

            return Response(
                {"message": "This code has expired. Request a new one."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if otp_record.attempts >= 5:

            otp_record.is_used = True
            otp_record.save(update_fields=['is_used'])

            return Response(
                {"message": "Too many attempts. Request a new code."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if not check_password(otp, otp_record.otp_hash):
            otp_record.attempts += 1

            if otp_record.attempts >= 5:
                otp_record.is_used = True

            otp_record.save(
                update_fields=['attempts', 'is_used']
            )
            return Response(
                {"message": "That code is incorrect."},
                status=status.HTTP_400_BAD_REQUEST
            )
        # Hash and update password
        user.set_password(new_password)
        user.save(update_fields=['password'])
        # OTP cannot be reused
        otp_record.is_used = True
        otp_record.save(update_fields=['is_used'])
        return Response(
            {"message": "Your password has been reset."},
            status=status.HTTP_200_OK
        )

class CustomTokenObtainPairView(TokenObtainPairView):
    serializer_class = CustomTokenObtainPairSerializer


class GoogleLoginView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = GoogleAuthorizationCodeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        claims = authenticate_google_authorization_code(serializer.validated_data['code'])
        user = get_or_create_google_user(claims)
        refresh = RefreshToken.for_user(user)

        return Response({
            'refresh': str(refresh),
            'access': str(refresh.access_token),
            'user': {
                'id': user.id,
                'email': user.email,
                'username': user.username,
                'role': user.role,
            },
        }, status=status.HTTP_200_OK)


class LogoutView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        refresh_token = request.data.get('refresh') or request.data.get('refresh_token')
        if not refresh_token:
            return Response(
                {"message": "Refresh token is required to log out."},
                status=status.HTTP_400_BAD_REQUEST
            )
        try:
            token = RefreshToken(refresh_token)
            token.blacklist()
            return Response(
                {"message": "Successfully logged out and session invalidated."},
                status=status.HTTP_200_OK
            )
        except TokenError:
            return Response(
                {"message": "Session invalidated."},
                status=status.HTTP_200_OK
            )
