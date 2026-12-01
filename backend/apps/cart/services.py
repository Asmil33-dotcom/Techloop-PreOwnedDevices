from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import APIException

from apps.combo_offers.models import ComboOffer
from apps.products.models import Product

from .models import Cart, CartItem

MAX_CART_RESERVATIONS = 3
CART_RESERVATION_MINUTES = 6
COMBO_OFFER_RESERVATION_MINUTES = 6



class CartConflict(APIException):
    status_code = 409
    default_detail = 'This item is reserved by another customer.'
    default_code = 'cart_conflict'


class CartUnavailable(APIException):
    status_code = 400
    default_detail = 'This item is no longer available.'
    default_code = 'cart_unavailable'


class CartOfferUnavailable(CartUnavailable):
    status_code = 404


def _get_cart(user):
    cart, _ = Cart.objects.get_or_create(user=user)
    return cart


def _release_expired_product(product, now):
    if product.reserved_until and product.reserved_until <= now:
        fields = ['reserved_until', 'reserved_by', 'updated_at']
        product.reserved_until = None
        product.reserved_by = None
        if product.status == 'archived':
            product.status = 'active'
            fields.append('status')
        product.save(update_fields=fields)


def _release_expired_offer(offer, now):
    if offer.reserved_until and offer.reserved_until <= now:
        fields = ['reserved_until', 'reserved_by', 'updated_at']
        offer.reserved_until = None
        offer.reserved_by = None
        if offer.status == 'archived':
            offer.status = 'active'
            fields.append('status')
        offer.save(update_fields=fields)


@transaction.atomic
def add_product(user, product_id):
    get_user_model().objects.select_for_update().get(pk=user.pk)
    cart = _get_cart(user)
    now = timezone.now()
    Product.objects.filter(
        status='archived',
        reserved_until__isnull=False,
        reserved_until__lte=now
    ).update(
        status='active',
        reserved_until=None,
        reserved_by=None
    )
    Product.objects.filter(
        reserved_until__isnull=False,
        reserved_until__lte=now
    ).exclude(status='archived').update(
        reserved_until=None,
        reserved_by=None
    )
    product = get_object_or_404(
        Product.objects.select_for_update(),
        pk=product_id
    )
    existing_item = CartItem.objects.filter(
        cart=cart,
        product=product
    ).first()
    _release_expired_product(product, now)

    if (
        product.reserved_by_id == user.id and
        product.reserved_until and
        product.reserved_until > now
    ):
        item, created = CartItem.objects.get_or_create(
            cart=cart,
            product=product
        )
        return item, created, False

    if product.status != 'active':
        if existing_item:
            existing_item.delete()
        raise CartUnavailable('This product is no longer available.')

    reservation_count = Product.objects.filter(
        reserved_by=user,
        reserved_until__gt=now
    ).count()
    if reservation_count >= MAX_CART_RESERVATIONS:
        raise CartUnavailable(
            'You can reserve up to 3 products at a time. '
            'Remove a product or wait for a reservation to expire.'
        )

    product.status = 'archived'
    product.reserved_by = user
    product.reserved_until = now + timedelta(minutes=CART_RESERVATION_MINUTES)
    product.save(update_fields=[
        'status',
        'reserved_by',
        'reserved_until',
        'updated_at',
    ])
    item, created = CartItem.objects.get_or_create(
        cart=cart,
        product=product
    )
    return item, created, bool(existing_item)


@transaction.atomic
def add_combo_offer(user, offer_id):
    get_user_model().objects.select_for_update().get(pk=user.pk)
    cart = _get_cart(user)
    offer = get_object_or_404(
        ComboOffer.objects.select_for_update(),
        pk=offer_id
    )
    existing_item = CartItem.objects.filter(
        cart=cart,
        combo_offer=offer
    ).first()
    now = timezone.now()
    _release_expired_offer(offer, now)

    if (
        offer.reserved_by_id == user.id and
        offer.reserved_until and
        offer.reserved_until > now
    ):
        item, created = CartItem.objects.get_or_create(
            cart=cart,
            combo_offer=offer
        )
        return item, created, False

    if offer.status != 'active':
        if offer.reserved_until and offer.reserved_until > now:
            raise CartConflict('This combo offer is already reserved.')
        if existing_item:
            existing_item.delete()
        raise CartOfferUnavailable('This combo offer is no longer available.')

    offer.status = 'archived'
    offer.reserved_by = user
    offer.reserved_until = now + timedelta(
        minutes=COMBO_OFFER_RESERVATION_MINUTES
    )
    offer.save(update_fields=[
        'status',
        'reserved_by',
        'reserved_until',
        'updated_at',
    ])
    item, created = CartItem.objects.get_or_create(
        cart=cart,
        combo_offer=offer
    )
    return item, created, bool(existing_item)


@transaction.atomic
def release_product(user, product_id):
    product = get_object_or_404(
        Product.objects.select_for_update(),
        pk=product_id
    )
    if product.reserved_by_id not in (None, user.id):
        raise CartConflict('This product is reserved by another customer.')

    if product.reserved_until and product.reserved_by_id == user.id:
        product.status = 'active'
        product.reserved_until = None
        product.reserved_by = None
        product.save(update_fields=[
            'status',
            'reserved_until',
            'reserved_by',
            'updated_at',
        ])

    CartItem.objects.filter(
        cart__user=user,
        product=product
    ).delete()


@transaction.atomic
def release_combo_offer(user, offer_id):
    offer = get_object_or_404(
        ComboOffer.objects.select_for_update(),
        pk=offer_id
    )
    if offer.reserved_by_id not in (None, user.id):
        raise CartConflict('This combo offer is reserved by another customer.')

    if offer.reserved_until and offer.reserved_by_id == user.id:
        offer.status = 'active'
        offer.reserved_until = None
        offer.reserved_by = None
        offer.save(update_fields=[
            'status',
            'reserved_until',
            'reserved_by',
            'updated_at',
        ])

    CartItem.objects.filter(
        cart__user=user,
        combo_offer=offer
    ).delete()


@transaction.atomic
def remove_cart_item(user, item_id):
    item = CartItem.objects.select_related(
        'product',
        'combo_offer'
    ).filter(cart__user=user, pk=item_id).first()
    if item is None:
        return False

    if item.product_id:
        if item.product.reserved_by_id in (None, user.id):
            release_product(user, item.product_id)
        else:
            item.delete()
    else:
        if item.combo_offer.reserved_by_id in (None, user.id):
            release_combo_offer(user, item.combo_offer_id)
        else:
            item.delete()
    return True


def release_expired_reservations(user=None):
    now = timezone.now()

    # Release expired product reservations
    product_qs = Product.objects.filter(
        reserved_until__isnull=False,
        reserved_until__lte=now
    )
    if user:
        product_qs = product_qs.filter(reserved_by=user)

    product_qs.filter(status='archived').update(
        status='active',
        reserved_by=None,
        reserved_until=None
    )
    product_qs.exclude(status='archived').update(
        reserved_by=None,
        reserved_until=None
    )

    # Release expired combo offer reservations
    offer_qs = ComboOffer.objects.filter(
        reserved_until__isnull=False,
        reserved_until__lte=now
    )
    if user:
        offer_qs = offer_qs.filter(reserved_by=user)

    offer_qs.filter(status='archived').update(
        status='active',
        reserved_by=None,
        reserved_until=None
    )
    offer_qs.exclude(status='archived').update(
        reserved_by=None,
        reserved_until=None
    )

    # Remove cart items whose reservation is expired or no longer held by this user.
    if user:
        CartItem.objects.filter(
            cart__user=user,
            product__isnull=False
        ).exclude(
            product__reserved_by=user,
            product__reserved_until__gt=now
        ).delete()
        CartItem.objects.filter(
            cart__user=user,
            combo_offer__isnull=False
        ).exclude(
            combo_offer__reserved_by=user,
            combo_offer__reserved_until__gt=now
        ).delete()
    else:
        CartItem.objects.filter(
            product__isnull=False,
            product__reserved_until__lte=now
        ).delete()
        CartItem.objects.filter(
            combo_offer__isnull=False,
            combo_offer__reserved_until__lte=now
        ).delete()
