import secrets
import smtplib

from datetime import timedelta

from django.conf import settings
from django.core.mail import EmailMessage, get_connection
from django.template.loader import render_to_string
from django.utils import timezone
from django.contrib.auth.hashers import make_password
from rest_framework.exceptions import APIException

from .models import EmailOTP, PendingRegistration


class OTPDeliveryError(APIException):
    status_code = 503
    default_detail = 'We couldn’t send your verification email. Please try again later.'
    default_code = 'otp_delivery_failed'


def send_otp_email(recipient_email, otp, purpose):
    if not settings.EMAIL_HOST_USER or not settings.EMAIL_HOST_PASSWORD:
        raise OTPDeliveryError()

    subject = 'Your TechLoop code'
    html_message = render_to_string(
        'emails/otp_verification.html',
        {'otp': otp, 'purpose': purpose},
    )

    try:
        connection = get_connection(
            'django.core.mail.backends.smtp.EmailBackend',
            host='smtp.gmail.com',
            port=587,
            username=settings.EMAIL_HOST_USER,
            password=settings.EMAIL_HOST_PASSWORD,
            use_tls=True,
            fail_silently=False,
        )
        email = EmailMessage(
            subject,
            html_message,
            settings.EMAIL_HOST_USER,
            [recipient_email],
            connection=connection,
        )
        email.content_subtype = 'html'
        sent_count = email.send(fail_silently=False)
    except (OSError, TimeoutError, smtplib.SMTPException):
        raise OTPDeliveryError() from None

    if sent_count != 1:
        raise OTPDeliveryError()

    return True


def generate_and_send_otp(user, purpose):

    # Check resend cooldown
    recent_otp = EmailOTP.objects.filter(
        user=user,
        purpose=purpose,
        created_at__gte=timezone.now() - timedelta(seconds=60)
    ).exists()

    if recent_otp:
        raise ValueError(
            "Please wait 60 seconds before requesting another code."
        )

    otp = str(secrets.randbelow(900000) + 100000)
    otp_hash = make_password(otp)

    otp_record = EmailOTP.objects.create(
        user=user,
        otp_hash=otp_hash,
        purpose=purpose,
        expires_at=timezone.now() + timedelta(minutes=5)
    )
    try:
        send_otp_email(user.email, otp, purpose)
    except Exception:
        otp_record.delete()
        raise

    EmailOTP.objects.filter(
        user=user,
        purpose=purpose,
        is_used=False
    ).exclude(pk=otp_record.pk).update(is_used=True)

    return True


def create_and_send_registration_otp(email, username, password):
    email = email.strip().lower()
    username = username.strip()

    recent_pending = PendingRegistration.objects.filter(
        email=email,
        updated_at__gte=timezone.now() - timedelta(seconds=60)
    ).exists()

    if recent_pending:
        raise ValueError(
            "Please wait 60 seconds before requesting another code."
        )

    otp = str(secrets.randbelow(900000) + 100000)
    otp_hash = make_password(otp)
    password_hash = make_password(password)

    send_otp_email(email, otp, 'email_verification')

    pending, _ = PendingRegistration.objects.update_or_create(
        email=email,
        defaults={
            'username': username,
            'password_hash': password_hash,
            'otp_hash': otp_hash,
            'attempts': 0,
            'expires_at': timezone.now() + timedelta(minutes=5),
        }
    )

    return pending


def resend_registration_otp(pending_record):
    if pending_record.updated_at >= timezone.now() - timedelta(seconds=60):
        raise ValueError(
            "Please wait 60 seconds before requesting another code."
        )

    otp = str(secrets.randbelow(900000) + 100000)
    otp_hash = make_password(otp)

    send_otp_email(pending_record.email, otp, 'email_verification')

    pending_record.otp_hash = otp_hash
    pending_record.attempts = 0
    pending_record.expires_at = timezone.now() + timedelta(minutes=5)
    pending_record.save(update_fields=['otp_hash', 'attempts', 'expires_at', 'updated_at'])

    return True
