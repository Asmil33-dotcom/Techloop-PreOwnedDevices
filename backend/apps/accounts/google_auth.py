import json
import re
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from rest_framework.exceptions import APIException, AuthenticationFailed


class GoogleIdentityProviderUnavailable(APIException):
    status_code = 503
    default_detail = 'Google sign-in is temporarily unavailable.'
    default_code = 'google_sign_in_unavailable'


def verify_google_id_token(credential):
    if not isinstance(credential, str) or not credential.strip():
        raise AuthenticationFailed('The Google credential is invalid.')

    client_id = settings.GOOGLE_OAUTH_CLIENT_ID
    if not client_id:
        raise GoogleIdentityProviderUnavailable(
            'Set GOOGLE_OAUTH_CLIENT_ID in the backend environment.'
        )

    tokeninfo_url = (
        'https://oauth2.googleapis.com/tokeninfo?'
        f'{urlencode({"id_token": credential})}'
    )
    try:
        with urlopen(tokeninfo_url, timeout=5) as response:
            claims = json.loads(response.read())
    except HTTPError as error:
        if error.code in (400, 401):
            raise AuthenticationFailed('The Google credential is invalid.') from None
        raise GoogleIdentityProviderUnavailable() from None
    except (URLError, TimeoutError, OSError):
        raise GoogleIdentityProviderUnavailable() from None
    except (json.JSONDecodeError, UnicodeDecodeError):
        raise GoogleIdentityProviderUnavailable() from None

    if not isinstance(claims, dict):
        raise AuthenticationFailed('The Google credential is invalid.')

    try:
        expires_at = int(claims.get('exp'))
    except (TypeError, ValueError):
        raise AuthenticationFailed('The Google credential is invalid.') from None

    email = claims.get('email')
    subject = claims.get('sub')
    if (
        claims.get('aud') != client_id
        or claims.get('iss') not in ('accounts.google.com', 'https://accounts.google.com')
        or str(claims.get('email_verified', '')).lower() != 'true'
        or not isinstance(email, str)
        or not email.strip()
        or not isinstance(subject, str)
        or not subject
        or expires_at <= int(time.time())
    ):
        raise AuthenticationFailed('The Google credential is invalid.')

    claims['email'] = email.strip().lower()
    return claims


def exchange_google_authorization_code(code):
    if not isinstance(code, str) or not code.strip():
        raise AuthenticationFailed('The Google authorization code is invalid.')

    client_id = settings.GOOGLE_OAUTH_CLIENT_ID
    client_secret = settings.GOOGLE_OAUTH_CLIENT_SECRET
    if not client_id:
        raise GoogleIdentityProviderUnavailable(
            'Set GOOGLE_OAUTH_CLIENT_ID in the backend environment.'
        )
    if not client_secret:
        raise GoogleIdentityProviderUnavailable(
            'Set GOOGLE_OAUTH_CLIENT_SECRET in the backend environment.'
        )

    request = Request(
        'https://oauth2.googleapis.com/token',
        data=urlencode({
            'code': code,
            'client_id': client_id,
            'client_secret': client_secret,
            'redirect_uri': 'postmessage',
            'grant_type': 'authorization_code',
        }).encode(),
        headers={'Content-Type': 'application/x-www-form-urlencoded'},
        method='POST',
    )
    try:
        with urlopen(request, timeout=5) as response:
            token_response = json.loads(response.read())
    except HTTPError as error:
        if error.code in (400, 401):
            raise AuthenticationFailed('The Google authorization code is invalid.') from None
        raise GoogleIdentityProviderUnavailable() from None
    except (URLError, TimeoutError, OSError):
        raise GoogleIdentityProviderUnavailable() from None
    except (json.JSONDecodeError, UnicodeDecodeError):
        raise GoogleIdentityProviderUnavailable() from None

    if not isinstance(token_response, dict) or not isinstance(token_response.get('id_token'), str):
        raise AuthenticationFailed('Google did not return a valid identity token.')

    return token_response['id_token']


def authenticate_google_authorization_code(code):
    id_token = exchange_google_authorization_code(code)
    return verify_google_id_token(id_token)


def _google_username(claims):
    User = get_user_model()
    display_name = claims.get('name') or claims['email'].partition('@')[0]
    if not isinstance(display_name, str):
        display_name = claims['email'].partition('@')[0]
    base = re.sub(r'[^\w.@+-]', '', display_name, flags=re.UNICODE).strip('._+-')
    if not base or not any(character.isalpha() for character in base):
        base = 'googleuser'

    suffix = re.sub(r'\W', '', claims['sub'])[-12:] or 'account'
    candidate = f'{base[:137]}_{suffix}'
    counter = 1
    while User.objects.filter(username__iexact=candidate).exists():
        extra = f'_{counter}'
        candidate = f'{base[:150 - len(suffix) - len(extra) - 1]}_{suffix}{extra}'
        counter += 1
    return candidate


@transaction.atomic
def get_or_create_google_user(claims):
    User = get_user_model()
    email = claims['email']
    user = User.objects.filter(email__iexact=email).first()
    if user is None:
        try:
            # Use a savepoint so a simultaneous first Google sign-in can
            # recover from the unique email constraint instead of failing.
            with transaction.atomic():
                user = User.objects.create_user(
                    username=_google_username(claims),
                    email=email,
                    password=None,
                    role='customer',
                    is_email_verified=True,
                )
        except IntegrityError:
            user = User.objects.filter(email__iexact=email).first()
            if user is None:
                raise

        if not user.is_active:
            raise AuthenticationFailed('This account is currently disabled.')
        if not user.is_email_verified:
            user.is_email_verified = True
            user.save(update_fields=['is_email_verified'])
    elif not user.is_active:
        raise AuthenticationFailed('This account is currently disabled.')
    elif not user.is_email_verified:
        user.is_email_verified = True
        user.save(update_fields=['is_email_verified'])

    return user
