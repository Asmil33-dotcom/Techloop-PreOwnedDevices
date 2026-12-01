from rest_framework import serializers
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password

from django.utils import timezone
from .models import User, PendingRegistration
from .services import generate_and_send_otp, create_and_send_registration_otp
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.tokens import RefreshToken
from django.db import transaction

User = get_user_model()


def validate_email_local_part(value):
    local_part = value.partition('@')[0]
    if len(local_part) < 5:
        raise serializers.ValidationError(
            'Use an email address with at least 5 characters before the @ sign.'
        )
    return value


def validate_username_has_letter(value):
    username = value.strip()
    if not any(character.isalpha() for character in username):
        raise serializers.ValidationError(
            'Include at least one letter in your username.'
        )
    return username


class EmailAddressField(serializers.EmailField):
    def to_internal_value(self, data):
        email = super().to_internal_value(data)
        return validate_email_local_part(email)


class RegisterSerializer(serializers.ModelSerializer):

    password = serializers.CharField(
        write_only=True,
        validators=[validate_password]
    )

    confirm_password = serializers.CharField(
        write_only=True
    )

    class Meta:
        model = User

        fields = [
            'id',
            'username',
            'email',
            'password',
            'confirm_password',
        ]

    def to_internal_value(self, data):
        username = data.get('username') if hasattr(data, 'get') else None
        if username is not None and not isinstance(username, str):
            raise serializers.ValidationError({
                'username': 'Enter a valid username.'
            })
        return super().to_internal_value(data)

    def validate_username(self, value):
        username = validate_username_has_letter(value)
        if len(username) < 3:
            raise serializers.ValidationError(
                'Enter a username with at least 3 characters.'
            )
        return username

    def validate_email(self, value):
        return validate_email_local_part(value.strip())

    def validate(self, attrs):

        if attrs['password'] != attrs['confirm_password']:
            raise serializers.ValidationError({
                'confirm_password': 'The passwords don’t match.'
            })

        username = attrs.get('username')
        email = attrs.get('email')
        if username and email:
            other_pending = PendingRegistration.objects.filter(
                username__iexact=username,
                expires_at__gt=timezone.now()
            ).exclude(email__iexact=email).exists()
            if other_pending:
                raise serializers.ValidationError({
                    'username': 'A user with that username already exists.'
                })

        return attrs

    @transaction.atomic
    def create(self, validated_data):

        validated_data.pop('confirm_password')

        username = validated_data['username']
        email = validated_data['email']
        password = validated_data['password']

        # Store user details temporarily and dispatch OTP
        # The permanent User record is ONLY created after OTP confirmation.
        pending = create_and_send_registration_otp(
            email=email,
            username=username,
            password=password
        )

        return pending
class UserDetailsSerializer(serializers.ModelSerializer):

    def validate_username(self, value):
        return validate_username_has_letter(value)

    def validate_email(self, value):
        return validate_email_local_part(value.strip())

    def validate_phone(self, value):
        if not value:
            return value

        if not value.isdigit() or not 10 <= len(value) <= 15:
            raise serializers.ValidationError(
                'Enter a phone number with 10 to 15 digits.'
            )

        return value

    class Meta:
        model = User

        fields = [
            'id',
            'username',
            'email',
            'phone',
            'role',
            'is_staff',
            'is_superuser',
            'created_at',
        ]
        read_only_fields = ['role', 'is_staff', 'is_superuser']

class ChangePasswordSerializer(serializers.Serializer):

    old_password = serializers.CharField(
        write_only=True
    )

    new_password = serializers.CharField(
        write_only=True
    )

    confirm_password = serializers.CharField(
        write_only=True
    )

    def validate(self, attrs):

        user = self.context['request'].user

        # Check current password
        if not user.check_password(attrs['old_password']):
            raise serializers.ValidationError({
                'old_password':                 'Your current password is incorrect.'
            })

        # Check new password
        if attrs['new_password'] != attrs['confirm_password']:
            raise serializers.ValidationError({
                'confirm_password': 'The passwords don’t match.'
            })

        # Validate password strength
        validate_password(attrs['new_password'], user=user)

        # Prevent reusing current password
        if user.check_password(attrs['new_password']):
            raise serializers.ValidationError({
                'new_password': 'Choose a password you haven’t used before.'
            })

        return attrs

    def save(self):

        user = self.context['request'].user

        user.set_password(self.validated_data['new_password'])

        user.save(update_fields=['password'])

        return user


class SendOTPSerializer(serializers.Serializer):

    email = EmailAddressField()

    purpose = serializers.ChoiceField(
        choices=[
            'email_verification',
            'password_reset'
        ]
    )


class VerifyOTPSerializer(serializers.Serializer):

    email = EmailAddressField()

    otp = serializers.RegexField(
        regex=r'^\d{6}$',
        error_messages={'invalid': 'Enter a valid 6-digit code.'}
    )

    purpose = serializers.ChoiceField(
        choices=[
            'email_verification',
            'password_reset'
        ]
    )


class ResetPasswordOTPSerializer(serializers.Serializer):

    email = EmailAddressField()

    otp = serializers.RegexField(
        regex=r'^\d{6}$',
        error_messages={'invalid': 'Enter a valid 6-digit code.'}
    )

    new_password = serializers.CharField(
        write_only=True
    )

    confirm_password = serializers.CharField(
        write_only=True
    )

    def validate(self, data):

        if data['new_password'] != data['confirm_password']:
            raise serializers.ValidationError(
                "The passwords don’t match."
            )

        user = User.objects.filter(
            email=data['email']
        ).first()

        if user:
            validate_password(data['new_password'], user=user)

        return data


class ForgotPasswordSerializer(serializers.Serializer):
    email = EmailAddressField()


class GoogleAuthorizationCodeSerializer(serializers.Serializer):
    code = serializers.CharField(
        write_only=True,
        max_length=4096,
        trim_whitespace=True,
    )


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):

    username_field = 'email'

    email = EmailAddressField()
    password = serializers.CharField(write_only=True)

    def validate(self, attrs):

        email = attrs.get('email')
        password = attrs.get('password')

        try:
            user = User.objects.get(email__iexact=email)
        except User.DoesNotExist:
            raise AuthenticationFailed('Invalid email or password.')

        if not user.check_password(password):
            raise AuthenticationFailed('Invalid email or password.')

        if not user.is_active:
            raise AuthenticationFailed('This account is currently disabled.')

        if not user.is_email_verified:
            raise AuthenticationFailed('Verify your email before signing in.')

        refresh = RefreshToken.for_user(user)
        return {
            'refresh': str(refresh),
            'access': str(refresh.access_token),
            'user': {
                'id': user.id,
                'email': user.email,
                'username': user.username,
                'role': user.role,
                'is_staff': user.is_staff,
                'is_superuser': user.is_superuser,
            }
        }
