from contextlib import redirect_stdout
import json
import re
from io import StringIO
import time
from unittest.mock import patch

from django.test import SimpleTestCase
from django.test import TestCase, override_settings
from rest_framework.exceptions import AuthenticationFailed, ValidationError
from rest_framework.test import APIClient

from .google_auth import (
    GoogleIdentityProviderUnavailable,
    exchange_google_authorization_code,
    verify_google_id_token,
)
from .models import EmailOTP, User, PendingRegistration
from .serializers import (
    EmailAddressField,
    RegisterSerializer,
    UserDetailsSerializer,
    VerifyOTPSerializer,
)
from .services import OTPDeliveryError, generate_and_send_otp


class RegisterSerializerValidationTests(TestCase):
    def test_registration_ignores_phone_number(self):
        serializer = RegisterSerializer()
        data = serializer.to_internal_value({
            'username': 'customer1',
            'email': 'customer@example.com',
            'phone': '1234567890',
            'password': 'StrongPassword123!',
            'confirm_password': 'StrongPassword123!',
        })

        self.assertNotIn('phone', serializer.fields)
        self.assertNotIn('phone', data)

    def test_rejects_non_string_username(self):
        serializer = RegisterSerializer()

        with self.assertRaises(ValidationError) as error:
            serializer.to_internal_value({
                'username': 123,
                'email': 'customer@example.com',
                'password': 'StrongPassword123!',
                'confirm_password': 'StrongPassword123!',
            })

        self.assertIn('Enter a valid username.', str(error.exception))

    def test_rejects_short_username(self):
        serializer = RegisterSerializer()

        with self.assertRaises(ValidationError):
            serializer.validate_username('ab')

    def test_username_requires_a_letter(self):
        serializer = RegisterSerializer()

        with self.assertRaises(ValidationError):
            serializer.validate_username('123_')

        self.assertEqual(serializer.validate_username('user123'), 'user123')

    def test_account_update_username_requires_a_letter(self):
        serializer = UserDetailsSerializer()

        with self.assertRaises(ValidationError):
            serializer.validate_username('123_')

    def test_rejects_short_email(self):
        serializer = RegisterSerializer()

        with self.assertRaises(ValidationError):
            serializer.validate_email('a@b.')

    def test_email_requires_five_characters_before_at_sign(self):
        serializer = RegisterSerializer()

        with self.assertRaises(ValidationError):
            serializer.validate_email('abcd@example.com')

        self.assertEqual(serializer.validate_email('abcde@example.com'), 'abcde@example.com')

    def test_email_field_enforces_local_part_minimum(self):
        field = EmailAddressField()

        with self.assertRaises(ValidationError):
            field.run_validation('abcd@example.com')

        self.assertEqual(field.run_validation('abcde@example.com'), 'abcde@example.com')

    def test_email_verification_otp_requires_six_digits(self):
        for otp in ('12345', '12a456', '1234567'):
            serializer = VerifyOTPSerializer(data={
                'email': 'customer@example.com',
                'otp': otp,
                'purpose': 'email_verification',
            })
            self.assertFalse(serializer.is_valid())


class MyAccountPrivilegeProtectionTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username='customer',
            email='customer@example.com',
            password='StrongPassword123!',
            role='customer',
        )
        self.client.force_authenticate(self.user)

    def test_profile_update_cannot_escalate_privileges(self):
        response = self.client.patch(
            '/api/accounts/me/',
            {
                'role': 'admin',
                'is_staff': True,
                'is_superuser': True,
            },
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        self.user.refresh_from_db()
        self.assertEqual(self.user.role, 'customer')
        self.assertFalse(self.user.is_staff)
        self.assertFalse(self.user.is_superuser)
        self.assertEqual(response.data['role'], 'customer')
        self.assertFalse(response.data['is_staff'])
        self.assertFalse(response.data['is_superuser'])

        admin_response = self.client.get('/api/accounts/admin/customers/')
        self.assertEqual(admin_response.status_code, 403)

    def test_admin_can_browse_catalog_but_cannot_use_customer_actions(self):
        admin = User.objects.create_user(
            username='read-only-admin',
            email='read-only-admin@example.com',
            password='StrongPassword123!',
            role='admin',
        )
        self.client.force_authenticate(admin)

        self.assertEqual(self.client.get('/api/accounts/me/').status_code, 200)
        self.assertEqual(self.client.get('/api/products/').status_code, 200)
        self.assertEqual(self.client.get('/api/categories/').status_code, 200)

        customer_actions = (
            self.client.patch(
                '/api/accounts/me/',
                {'first_name': 'Changed'},
                format='json',
            ),
            self.client.get('/api/cart/'),
            self.client.post(
                '/api/cart/items/',
                {'product_id': 1},
                format='json',
            ),
            self.client.get('/api/wishlist/'),
            self.client.post(
                '/api/wishlist/',
                {'product_id': 1},
                format='json',
            ),
            self.client.post('/api/products/1/reserve/', {}, format='json'),
            self.client.post('/api/combo-offers/1/reserve/', {}, format='json'),
            self.client.post('/api/orders/checkout/', {}, format='json'),
            self.client.post(
                '/api/reviews/',
                {'rating': 5, 'comment': 'A test review.'},
                format='json',
            ),
            self.client.post(
                '/api/contact-messages/',
                {
                    'name': 'Admin',
                    'email': admin.email,
                    'category': 'other',
                    'subject': 'Test',
                    'message': 'This is a test message.',
                },
                format='json',
            ),
        )

        self.assertTrue(all(response.status_code == 403 for response in customer_actions))


class OTPDeliveryTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='otp-customer',
            email='otp-customer@example.com',
            password='StrongPassword123!'
        )
        
    @override_settings(
        EMAIL_HOST_USER='techloop@gmail.com',
        EMAIL_HOST_PASSWORD='test-app-password'
    )
    def test_sends_to_user_through_gmail_without_terminal_output(self):
        output = StringIO()
        connection = object()
        with (
            patch('apps.accounts.services.get_connection', return_value=connection) as get_connection,
            patch('apps.accounts.services.EmailMessage') as email_message,
            redirect_stdout(output),
        ):
            email_message.return_value.send.return_value = 1
            result = generate_and_send_otp(self.user, 'email_verification')

        self.assertTrue(result)
        self.assertEqual(output.getvalue(), '')
        email_message.assert_called_once()
        email = email_message.return_value
        self.assertEqual(email_message.call_args.args[2], 'techloop@gmail.com')
        self.assertEqual(email_message.call_args.args[3], [self.user.email])
        self.assertIs(email_message.call_args.kwargs['connection'], connection)
        html_message = email_message.call_args.args[1]
        self.assertIn('Verify Your Email', html_message)
        self.assertRegex(html_message, r'<h1[^>]*>\s*\d{6}\s*</h1>')
        self.assertEqual(email.content_subtype, 'html')
        email.send.assert_called_once_with(fail_silently=False)
        self.assertEqual(get_connection.call_args.args[0], 'django.core.mail.backends.smtp.EmailBackend')
        self.assertEqual(get_connection.call_args.kwargs['host'], 'smtp.gmail.com')
        self.assertTrue(get_connection.call_args.kwargs['use_tls'])
        self.assertEqual(EmailOTP.objects.filter(user=self.user, is_used=False).count(), 1)

    @override_settings(
        EMAIL_HOST_USER='techloop@gmail.com',
        EMAIL_HOST_PASSWORD='test-app-password'
    )
    def test_password_reset_email_uses_reset_copy(self):
        with (
            patch('apps.accounts.services.get_connection'),
            patch('apps.accounts.services.EmailMessage') as email_message,
        ):
            email_message.return_value.send.return_value = 1
            generate_and_send_otp(self.user, 'password_reset')

        html_message = email_message.call_args.args[1]
        self.assertIn('Reset Your Password', html_message)
        self.assertNotIn('Verify Your Email', html_message)

    @override_settings(EMAIL_HOST_USER='', EMAIL_HOST_PASSWORD='')
    def test_missing_gmail_credentials_fails_without_creating_otp(self):
        output = StringIO()
        with redirect_stdout(output), self.assertRaises(OTPDeliveryError):
            generate_and_send_otp(self.user, 'email_verification')

        self.assertEqual(output.getvalue(), '')
        self.assertFalse(EmailOTP.objects.filter(user=self.user).exists())

    @override_settings(
        EMAIL_HOST_USER='techloop@gmail.com',
        EMAIL_HOST_PASSWORD='test-app-password'
    )
    def test_failed_email_delivery_invalidates_the_code(self):
        with (
            patch('apps.accounts.services.get_connection'),
            patch('apps.accounts.services.EmailMessage') as email_message,
            self.assertRaises(OTPDeliveryError),
        ):
            email_message.return_value.send.side_effect = OSError('SMTP failure')
            generate_and_send_otp(self.user, 'email_verification')

        self.assertFalse(EmailOTP.objects.filter(user=self.user).exists())


class GoogleTokenVerificationTests(SimpleTestCase):
    @override_settings(GOOGLE_OAUTH_CLIENT_ID='expected-client-id')
    @patch('apps.accounts.google_auth.urlopen')
    def test_rejects_credential_issued_for_another_client(self, mock_urlopen):
        claims = {
            'aud': 'another-client-id',
            'iss': 'https://accounts.google.com',
            'email_verified': 'true',
            'email': 'google-user@example.com',
            'sub': 'google-subject',
            'exp': str(int(time.time()) + 60),
        }
        mock_urlopen.return_value.__enter__.return_value.read.return_value = (
            json.dumps(claims).encode()
        )

        with self.assertRaises(AuthenticationFailed):
            verify_google_id_token('google-id-token')

    def test_rejects_an_empty_credential_without_calling_google(self):
        with self.assertRaises(AuthenticationFailed):
            verify_google_id_token('')

    @override_settings(
        GOOGLE_OAUTH_CLIENT_ID='expected-client-id',
        GOOGLE_OAUTH_CLIENT_SECRET='test-client-secret',
    )
    @patch('apps.accounts.google_auth.urlopen')
    def test_authorization_code_exchange_uses_backend_client_secret(self, mock_urlopen):
        mock_urlopen.return_value.__enter__.return_value.read.return_value = (
            b'{"id_token":"google-id-token"}'
        )

        id_token = exchange_google_authorization_code('authorization-code')

        request = mock_urlopen.call_args.args[0]
        self.assertEqual(id_token, 'google-id-token')
        self.assertIn(b'client_secret=test-client-secret', request.data)
        self.assertIn(b'code=authorization-code', request.data)
        self.assertIn(b'redirect_uri=postmessage', request.data)

    @override_settings(
        GOOGLE_OAUTH_CLIENT_ID='expected-client-id',
        GOOGLE_OAUTH_CLIENT_SECRET='',
    )
    def test_code_exchange_requires_backend_client_secret(self):
        with self.assertRaises(GoogleIdentityProviderUnavailable) as error:
            exchange_google_authorization_code('authorization-code')

        self.assertIn('GOOGLE_OAUTH_CLIENT_SECRET', str(error.exception))

    def test_rejects_an_empty_authorization_code(self):
        with self.assertRaises(AuthenticationFailed):
            exchange_google_authorization_code('')


class GoogleLoginTests(TestCase):
    @patch('apps.accounts.views.authenticate_google_authorization_code')
    def test_google_login_creates_verified_user_and_returns_tokens(self, mock_verify):
        mock_verify.return_value = {
            'email': 'google-user@example.com',
            'sub': 'google-subject-123',
            'name': 'Google User',
        }

        response = APIClient().post(
            '/api/accounts/google/',
            {'code': 'authorization-code'},
            format='json',
        )

        user = User.objects.get(email='google-user@example.com')
        self.assertEqual(response.status_code, 200)
        self.assertTrue(user.is_email_verified)
        self.assertFalse(user.has_usable_password())
        self.assertTrue(response.data['access'])
        self.assertTrue(response.data['refresh'])
        self.assertEqual(response.data['user']['id'], user.id)

    @patch('apps.accounts.views.authenticate_google_authorization_code')
    def test_google_login_verifies_matching_existing_account(self, mock_verify):
        user = User.objects.create_user(
            username='existing-google-user',
            email='google-user@example.com',
            password='StrongPassword123!',
            is_email_verified=False,
        )
        mock_verify.return_value = {
            'email': 'GOOGLE-USER@example.com',
            'sub': 'google-subject-123',
            'name': 'Google User',
        }

        response = APIClient().post(
            '/api/accounts/google/',
            {'code': 'authorization-code'},
            format='json',
        )

        user.refresh_from_db()
        self.assertEqual(response.status_code, 200)
        self.assertTrue(user.is_email_verified)
        self.assertEqual(User.objects.count(), 1)


class LogoutAndTokenBlacklistTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username='testlogoutuser',
            email='testlogout@example.com',
            password='Password123!',
            is_email_verified=True,
        )

    def test_logout_blacklists_refresh_token(self):
        login_resp = self.client.post(
            '/api/token/',
            {'email': 'testlogout@example.com', 'password': 'Password123!'},
            format='json'
        )
        self.assertEqual(login_resp.status_code, 200)
        refresh_token = login_resp.data['refresh']

        # Verify refresh works before logout
        refresh_resp = self.client.post(
            '/api/token/refresh/',
            {'refresh': refresh_token},
            format='json'
        )
        self.assertEqual(refresh_resp.status_code, 200)

        # Call logout endpoint
        logout_resp = self.client.post(
            '/api/accounts/logout/',
            {'refresh': refresh_token},
            format='json'
        )
        self.assertEqual(logout_resp.status_code, 200)

        # Verify refresh token is blacklisted and cannot be used
        refresh_after_logout = self.client.post(
            '/api/token/refresh/',
            {'refresh': refresh_token},
            format='json'
        )
        self.assertEqual(refresh_after_logout.status_code, 401)

    def test_logout_without_refresh_token_fails(self):
        response = self.client.post('/api/accounts/logout/', {}, format='json')
        self.assertEqual(response.status_code, 400)

    def test_logout_with_invalid_token_handles_gracefully(self):
        response = self.client.post('/api/accounts/logout/', {'refresh': 'invalid.token.here'}, format='json')
        self.assertEqual(response.status_code, 200)


class AdminCustomerViewTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_user(
            username='storeadmin',
            email='storeadmin@example.com',
            password='StrongPassword123!',
            role='admin',
        )
        self.customer = User.objects.create_user(
            username='customer',
            email='customer@example.com',
            password='StrongPassword123!',
            role='customer',
        )
        self.staff = User.objects.create_superuser(
            username='staffadmin',
            email='staffadmin@example.com',
            password='StrongPassword123!',
        )
        self.client.force_authenticate(self.admin)

    def test_admin_filter_returns_role_and_staff_admin_accounts(self):
        response = self.client.get('/api/accounts/admin/customers/', {'type': 'admin'})

        self.assertEqual(response.status_code, 200)
        usernames = {item['username'] for item in response.data['results']}
        self.assertIn('storeadmin', usernames)
        self.assertIn('staffadmin', usernames)
        self.assertNotIn('customer', usernames)

    def test_customer_filter_excludes_admin_accounts(self):
        response = self.client.get('/api/accounts/admin/customers/', {'type': 'customer'})

        self.assertEqual(response.status_code, 200)
        usernames = {item['username'] for item in response.data['results']}
        self.assertIn('customer', usernames)
        self.assertNotIn('storeadmin', usernames)
        self.assertNotIn('staffadmin', usernames)


class TemporaryRegistrationFlowTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    @patch('apps.accounts.services.send_otp_email')
    def test_registration_stores_data_temporarily_not_in_user_table(self, mock_send):
        mock_send.return_value = True

        data = {
            'username': 'newuser123',
            'email': 'newuser@example.com',
            'password': 'StrongPassword123!',
            'confirm_password': 'StrongPassword123!',
        }

        response = self.client.post('/api/accounts/register/', data, format='json')
        self.assertEqual(response.status_code, 201)

        # Permanent User table MUST NOT contain this user yet!
        self.assertFalse(User.objects.filter(email='newuser@example.com').exists())
        self.assertFalse(User.objects.filter(username='newuser123').exists())

        # Temporary PendingRegistration table MUST contain the details
        pending = PendingRegistration.objects.filter(email='newuser@example.com').first()
        self.assertIsNotNone(pending)
        self.assertEqual(pending.username, 'newuser123')
        self.assertTrue(pending.password_hash)
        self.assertTrue(pending.otp_hash)

        # Email OTP was dispatched
        mock_send.assert_called_once()
        sent_email, otp_sent, purpose = mock_send.call_args.args
        self.assertEqual(sent_email, 'newuser@example.com')
        self.assertEqual(len(otp_sent), 6)
        self.assertEqual(purpose, 'email_verification')

    @patch('apps.accounts.services.send_otp_email')
    def test_user_permanently_created_only_after_otp_verified(self, mock_send):
        mock_send.return_value = True

        # Step 1: Register
        data = {
            'username': 'confirmeduser',
            'email': 'confirmed@example.com',
            'password': 'StrongPassword123!',
            'confirm_password': 'StrongPassword123!',
        }
        self.client.post('/api/accounts/register/', data, format='json')

        # Grab the OTP that was sent
        otp_sent = mock_send.call_args.args[1]

        # User is NOT yet in User table
        self.assertFalse(User.objects.filter(email='confirmed@example.com').exists())

        # Step 2: Attempt with wrong OTP
        wrong_resp = self.client.post('/api/accounts/verify-otp/', {
            'email': 'confirmed@example.com',
            'otp': '999999',
            'purpose': 'email_verification',
        }, format='json')
        self.assertEqual(wrong_resp.status_code, 400)
        self.assertFalse(User.objects.filter(email='confirmed@example.com').exists())

        # Step 3: Verify with correct OTP
        verify_resp = self.client.post('/api/accounts/verify-otp/', {
            'email': 'confirmed@example.com',
            'otp': otp_sent,
            'purpose': 'email_verification',
        }, format='json')
        self.assertEqual(verify_resp.status_code, 200)

        # Now, and ONLY now, user is permanently created in User table!
        user = User.objects.filter(email='confirmed@example.com').first()
        self.assertIsNotNone(user)
        self.assertEqual(user.username, 'confirmeduser')
        self.assertTrue(user.is_email_verified)
        self.assertTrue(user.check_password('StrongPassword123!'))

        # PendingRegistration has been cleaned up
        self.assertFalse(PendingRegistration.objects.filter(email='confirmed@example.com').exists())

        # Step 4: User can log in successfully
        login_resp = self.client.post('/api/token/', {
            'email': 'confirmed@example.com',
            'password': 'StrongPassword123!',
        }, format='json')
        self.assertEqual(login_resp.status_code, 200)
        self.assertIn('access', login_resp.data)


