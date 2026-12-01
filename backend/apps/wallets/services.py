from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.core.exceptions import ValidationError

from .models import Wallet, WalletTransaction


def parse_positive_amount(value):
    try:
        amount = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        raise ValidationError('Enter a valid wallet amount.')
    if amount <= 0:
        raise ValidationError('Wallet amount must be greater than zero.')
    return amount.quantize(Decimal('0.01'))


@transaction.atomic
def adjust_wallet(user, amount, transaction_type, description, performed_by=None,
                  reference_type='manual', reference_id=''):
    wallet = Wallet.objects.select_for_update().get(user=user)
    amount = parse_positive_amount(amount)

    if transaction_type == 'debit':
        if wallet.available_balance < amount:
            raise ValidationError('Insufficient wallet balance.')
        wallet.available_balance -= amount
    else:
        wallet.available_balance += amount

    wallet.save(update_fields=['available_balance', 'updated_at'])
    if transaction_type == 'debit':
        wallet_type = 'debit'
    elif transaction_type == 'credit':
        wallet_type = 'credit'
    else:
        wallet_type = 'manual_adjustment'
    wallet_transaction = WalletTransaction.objects.create(
        wallet=wallet,
        transaction_type=wallet_type,
        amount=amount,
        description=description,
        reference_type=reference_type,
        reference_id=reference_id,
        performed_by=performed_by,
        status='completed',
    )
    return wallet_transaction


@transaction.atomic
def pay_with_wallet(order):
    from apps.orders.models import Order

    order = Order.objects.select_for_update().get(pk=order.pk)
    if order.payment_status == 'paid' or order.status == 'confirmed':
        raise ValidationError('This order has already been paid.')
    wallet = Wallet.objects.select_for_update().get(user=order.user)
    amount = order.total_amount
    if wallet.available_balance < amount:
        raise ValidationError('Insufficient wallet balance.')

    wallet.available_balance -= amount
    wallet.save(update_fields=['available_balance', 'updated_at'])
    WalletTransaction.objects.create(
        wallet=wallet,
        transaction_type='purchase',
        amount=amount,
        description=f'Payment for Order #{order.id}',
        reference_type='order',
        reference_id=str(order.id),
        status='completed',
    )
    order.payment_method = 'wallet'
    order.payment_status = 'paid'
    order.status = 'confirmed'
    order.save(update_fields=['payment_method', 'payment_status', 'status'])
    return wallet


@transaction.atomic
def credit_refund(order, refund_type, amount, reason=''):
    from .models import Refund

    existing = Refund.objects.select_for_update().filter(
        order=order,
        refund_type=refund_type,
    ).first()
    if existing:
        raise ValidationError('A refund of this type has already been processed for this order.')

    wallet = Wallet.objects.select_for_update().get(user=order.user)
    amount = parse_positive_amount(amount)
    refund = Refund.objects.create(
        order=order,
        customer=order.user,
        refund_type=refund_type,
        amount=amount,
        status='approved',
        reason=reason,
    )

    wallet.available_balance += amount
    wallet.save(update_fields=['available_balance', 'updated_at'])
    wallet_transaction = WalletTransaction.objects.create(
        wallet=wallet,
        transaction_type='refund',
        amount=amount,
        description=f'{refund_type.title()} refund for Order #{order.id}',
        reference_type=refund_type,
        reference_id=str(order.id),
        status='completed',
    )
    refund.transaction = wallet_transaction
    refund.status = 'completed'
    refund.save(update_fields=['transaction', 'status', 'updated_at'])
    return refund, True
