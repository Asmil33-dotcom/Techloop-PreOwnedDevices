from django.core.exceptions import ValidationError
from decimal import Decimal, InvalidOperation
from django.conf import settings
from django.db import transaction
from django.db.models import Q, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone

import hashlib
import hmac
import requests

from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsStoreAdmin
from apps.orders.models import Order
from .models import Wallet, WalletTransaction, WalletDeposit
from .serializers import (
    AdminWalletSerializer,
    RefundSerializer,
    WalletAdjustmentSerializer,
    WalletSerializer,
    WalletTransactionSerializer,
)
from .services import adjust_wallet, credit_refund


class CustomerWalletView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        wallet, _ = Wallet.objects.get_or_create(user=request.user)
        return Response(WalletSerializer(wallet, context={'request': request}).data)


class CustomerWalletTransactionsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        wallet, _ = Wallet.objects.get_or_create(user=request.user)
        transactions = wallet.transactions.all()
        transaction_type = request.query_params.get('transaction_type', '').strip()
        date_from = request.query_params.get('date_from', '').strip()
        date_to = request.query_params.get('date_to', '').strip()
        if transaction_type:
            transactions = transactions.filter(transaction_type=transaction_type)
        if date_from:
            transactions = transactions.filter(created_at__date__gte=date_from)
        if date_to:
            transactions = transactions.filter(created_at__date__lte=date_to)
        return Response(WalletTransactionSerializer(transactions, many=True).data)


class WalletDepositCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        try:
            amount = Decimal(str(request.data.get('amount')))
        except (InvalidOperation, TypeError, ValueError):
            return Response({'detail': 'Enter a valid deposit amount.'}, status=status.HTTP_400_BAD_REQUEST)

        amount = amount.quantize(Decimal('0.01'))
        if amount < Decimal('1.00'):
            return Response({'detail': 'Minimum wallet deposit is ₹1.'}, status=status.HTTP_400_BAD_REQUEST)
        if amount > Decimal('200000.00'):
            return Response({'detail': 'Maximum wallet deposit is ₹2,00,000.'}, status=status.HTTP_400_BAD_REQUEST)

        if not settings.RAZORPAY_KEY_ID or not settings.RAZORPAY_KEY_SECRET:
            return Response({'detail': 'Online deposits are not configured.'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

        wallet, _ = Wallet.objects.get_or_create(user=request.user)
        amount_paise = int((amount * 100).to_integral_value())
        razorpay_response = requests.post(
            'https://api.razorpay.com/v1/orders',
            auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET),
            json={
                'amount': amount_paise,
                'currency': 'INR',
                'receipt': f'wallet_{request.user.id}_{timezone.now().strftime("%Y%m%d%H%M%S")}',
                'payment_capture': 1,
            },
            timeout=15,
        )
        if razorpay_response.status_code not in (200, 201):
            return Response({'detail': 'Could not create the wallet deposit.'}, status=status.HTTP_502_BAD_GATEWAY)

        razorpay_order = razorpay_response.json()
        deposit = WalletDeposit.objects.create(
            wallet=wallet,
            amount=amount,
            razorpay_order_id=razorpay_order['id'],
        )
        return Response({
            'key_id': settings.RAZORPAY_KEY_ID,
            'order_id': deposit.razorpay_order_id,
            'amount': amount_paise,
            'currency': 'INR',
            'deposit_id': deposit.id,
        }, status=status.HTTP_201_CREATED)


class WalletDepositVerifyView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        razorpay_order_id = request.data.get('razorpay_order_id', '').strip()
        razorpay_payment_id = request.data.get('razorpay_payment_id', '').strip()
        razorpay_signature = request.data.get('razorpay_signature', '').strip()
        if not all([razorpay_order_id, razorpay_payment_id, razorpay_signature]):
            return Response({'detail': 'Missing Razorpay deposit details.'}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            deposit = get_object_or_404(
                WalletDeposit.objects.select_for_update().select_related('wallet'),
                razorpay_order_id=razorpay_order_id,
                wallet__user=request.user,
            )
            if deposit.status == 'completed':
                return Response(WalletSerializer(deposit.wallet).data)
            if deposit.status != 'pending':
                return Response({'detail': 'This deposit is no longer payable.'}, status=status.HTTP_400_BAD_REQUEST)

            expected_signature = hmac.new(
                settings.RAZORPAY_KEY_SECRET.encode('utf-8'),
                f'{razorpay_order_id}|{razorpay_payment_id}'.encode('utf-8'),
                hashlib.sha256,
            ).hexdigest()
            if not hmac.compare_digest(expected_signature, razorpay_signature):
                deposit.status = 'failed'
                deposit.save(update_fields=['status'])
                return Response({'detail': 'Deposit verification failed.'}, status=status.HTTP_400_BAD_REQUEST)

            wallet = Wallet.objects.select_for_update().get(pk=deposit.wallet_id)
            wallet.available_balance += deposit.amount
            wallet.save(update_fields=['available_balance', 'updated_at'])
            wallet_transaction = WalletTransaction.objects.create(
                wallet=wallet,
                transaction_type='credit',
                amount=deposit.amount,
                description='Wallet deposit',
                reference_type='wallet_deposit',
                reference_id=str(deposit.id),
                status='completed',
            )
            deposit.razorpay_payment_id = razorpay_payment_id
            deposit.razorpay_signature = razorpay_signature
            deposit.status = 'completed'
            deposit.transaction = wallet_transaction
            deposit.completed_at = timezone.now()
            deposit.save(update_fields=[
                'razorpay_payment_id',
                'razorpay_signature',
                'status',
                'transaction',
                'completed_at',
            ])

        return Response(WalletSerializer(wallet).data)


class WalletPaymentView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        order = get_object_or_404(Order, pk=pk, user=request.user)
        if order.payment_status == 'paid':
            return Response({'detail': 'This order has already been paid.'}, status=status.HTTP_400_BAD_REQUEST)
        if order.payment_status == 'failed':
            return Response({'detail': 'Pay a new order; failed payment orders cannot be retried with wallet.'}, status=status.HTTP_400_BAD_REQUEST)

        from .services import pay_with_wallet

        try:
            pay_with_wallet(order)
        except ValidationError as error:
            return Response({'detail': str(error)}, status=status.HTTP_400_BAD_REQUEST)

        from apps.cart.models import CartItem
        from apps.orders.views import mark_order_items_sold
        mark_order_items_sold(order)
        CartItem.objects.filter(cart__user=request.user).delete()
        return Response(WalletSerializer(Wallet.objects.get(user=request.user)).data)


class AdminWalletListView(APIView):
    permission_classes = [IsStoreAdmin]

    def get(self, request):
        wallets = Wallet.objects.select_related('user').prefetch_related('transactions').filter(user__role='customer')
        search = request.query_params.get('search', '').strip()
        balance_filter = request.query_params.get('balance_status', '').strip().lower()
        if search:
            wallets = wallets.filter(
                Q(user__username__icontains=search)
                | Q(user__email__icontains=search)
                | Q(user__phone__icontains=search)
            )
        if balance_filter == 'active':
            wallets = wallets.filter(available_balance__gt=0)
        elif balance_filter == 'zero':
            wallets = wallets.filter(available_balance=0)
        return Response({
            'wallets': AdminWalletSerializer(wallets, many=True).data,
            'outstanding_balance': wallets.aggregate(total=Sum('available_balance'))['total'] or 0,
        })


class AdminWalletDetailView(APIView):
    permission_classes = [IsStoreAdmin]

    def get(self, request, pk):
        wallet = get_object_or_404(
            Wallet.objects.select_related('user').prefetch_related('transactions'),
            pk=pk,
            user__role='customer',
        )
        return Response(AdminWalletSerializer(wallet).data)


class AdminWalletAdjustmentView(APIView):
    permission_classes = [IsStoreAdmin]

    def post(self, request, pk):
        serializer = WalletAdjustmentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        wallet = get_object_or_404(Wallet, pk=pk, user__role='customer')
        try:
            transaction_record = adjust_wallet(
                wallet.user,
                serializer.validated_data['amount'],
                serializer.validated_data['action'],
                serializer.validated_data['reason'],
                performed_by=request.user,
                reference_type='admin_manual',
                reference_id=str(request.user.id),
            )
        except ValidationError as error:
            return Response({'detail': str(error)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(WalletTransactionSerializer(transaction_record).data, status=status.HTTP_201_CREATED)


class RefundProcessView(APIView):
    permission_classes = [IsStoreAdmin]

    def post(self, request, pk):
        order = get_object_or_404(
            Order.objects.select_for_update().select_related('user', 'return_request'),
            pk=pk,
        )
        refund_type = request.data.get('refund_type', '').strip().lower()
        reason = request.data.get('reason', '').strip()

        if refund_type not in ('cancellation', 'return'):
            return Response({'detail': 'Refund type must be cancellation or return.'}, status=status.HTTP_400_BAD_REQUEST)
        if refund_type == 'cancellation':
            if order.status != 'cancelled':
                return Response({'detail': 'Only cancelled orders can receive a cancellation refund.'}, status=status.HTTP_400_BAD_REQUEST)
        elif refund_type == 'return':
            return_request = getattr(order, 'return_request', None)
            if not return_request or return_request.status != 'completed':
                return Response({'detail': 'The return must be received and completed before refund.'}, status=status.HTTP_400_BAD_REQUEST)

        if order.payment_status not in ('paid', 'wallet'):
            return Response({'detail': 'No completed payment is eligible for refund.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            refund_record, created = credit_refund(order, refund_type, order.total_amount, reason)
        except ValidationError as error:
            return Response({'detail': str(error)}, status=status.HTTP_400_BAD_REQUEST)

        order.payment_status = 'refunded'
        order.save(update_fields=['payment_status'])
        return Response(RefundSerializer(refund_record).data, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)
