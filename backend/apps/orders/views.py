from datetime import timedelta
import hashlib
import hmac

import requests
from django.conf import settings
from django.db import transaction
from django.db.models import Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone

from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.addresses.models import Address
from apps.cart.models import Cart, CartItem
from apps.cart.services import release_expired_reservations
from apps.combo_offers.models import ComboOffer
from apps.products.models import Product
from apps.accounts.permissions import IsStoreAdmin
from config.pagination import StorePageNumberPagination

from .models import Order, OrderItem, OrderCancellation, OrderReturn
from .serializers import (
    AdminOrderSerializer,
    AdminOrderTrackingSerializer,
    OrderSerializer,
)


class OrderCancelView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        order = get_object_or_404(Order, pk=pk, user=request.user)

        if order.payment_status == 'failed' or order.status == 'payment_failed':
            return Response(
                {'detail': 'Failed payment orders cannot be cancelled. Retry payment or leave the order unpaid.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        if order.status not in ['pending', 'confirmed']:
            return Response(
                {'detail': f'Order cannot be cancelled in its current status: {order.status}'},
                status=status.HTTP_400_BAD_REQUEST
            )

        reason = request.data.get('reason')
        if not reason:
            return Response(
                {'detail': 'Reason for cancellation is required.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        was_paid = order.payment_status in ['paid', 'wallet', 'cod']
        with transaction.atomic():
            order = Order.objects.select_for_update().select_related('user').get(pk=order.pk)
            order.status = 'cancelled'
            order.save(update_fields=['status'])

            OrderCancellation.objects.create(
                order=order,
                reason=reason
            )

            release_order_items(order, clear_reservation=True)

            if was_paid:
                from apps.wallets.services import credit_refund
                credit_refund(
                    order,
                    'cancellation',
                    order.total_amount,
                    reason,
                )
                order.payment_status = 'refunded'
                order.save(update_fields=['payment_status'])

        return Response({'detail': 'Order cancelled successfully.'})


class OrderReturnView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        order = get_object_or_404(Order, pk=pk, user=request.user)

        if order.status != 'delivered':
            return Response(
                {'detail': 'Only delivered orders can be returned.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        if OrderReturn.objects.filter(order=order).exists():
            return Response(
                {'detail': 'Return request already exists for this order.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        reason = request.data.get('reason', '').strip()
        if not reason:
            return Response(
                {'detail': 'Reason for return is required.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        with transaction.atomic():
            order.status = 'return_requested'
            order.save(update_fields=['status'])
            OrderReturn.objects.create(
                order=order,
                reason=reason,
                status='pending'
            )

        return Response({'detail': 'Return request submitted successfully. Awaiting admin approval.'})


class AdminReturnsListView(APIView):
    permission_classes = [IsStoreAdmin]

    def get(self, request):
        from django.db.models import Q
        orders = Order.objects.select_related('user', 'address', 'return_request', 'cancellation').prefetch_related(
            'items__product', 'items__combo_offer'
        ).filter(
            Q(return_request__isnull=False) | Q(cancellation__isnull=False) | Q(status__in=['return_requested', 'returned', 'cancelled'])
        ).order_by('-created_at')

        request_type = request.query_params.get('type', '').strip().lower()
        status_filter = request.query_params.get('status', '').strip().lower()
        search = request.query_params.get('search', '').strip()

        if request_type == 'returns':
            orders = orders.filter(return_request__isnull=False)
        elif request_type == 'cancellations':
            orders = orders.filter(cancellation__isnull=False)

        if status_filter:
            if status_filter in ['pending', 'approved', 'rejected', 'completed']:
                orders = orders.filter(return_request__status=status_filter)
            elif status_filter in dict(Order.STATUS_CHOICES):
                orders = orders.filter(status=status_filter)

        if search:
            query = (
                Q(user__username__icontains=search)
                | Q(user__email__icontains=search)
                | Q(items__product__name__icontains=search)
                | Q(items__combo_offer__title__icontains=search)
                | Q(return_request__reason__icontains=search)
                | Q(cancellation__reason__icontains=search)
            )
            if search.isdigit():
                query |= Q(id=int(search))
            orders = orders.filter(query).distinct()

        return Response(AdminOrderSerializer(orders, many=True, context={'request': request}).data)


class AdminReturnActionView(APIView):
    permission_classes = [IsStoreAdmin]

    def post(self, request, pk):
        order = get_object_or_404(
            Order.objects.select_related('user', 'return_request').prefetch_related(
                'items__product', 'items__combo_offer'
            ),
            pk=pk
        )

        return_request = getattr(order, 'return_request', None)
        if not return_request:
            return Response(
                {'detail': 'This order has no return request.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        action = request.data.get('action', '').strip().lower()
        admin_comment = request.data.get('admin_comment', '').strip()

        if action not in ['approve', 'allow', 'reject', 'complete']:
            return Response(
                {'detail': "Action must be 'approve', 'allow', 'reject', or 'complete'."},
                status=status.HTTP_400_BAD_REQUEST
            )

        with transaction.atomic():
            if action in ['approve', 'allow']:
                return_request.status = 'approved'
                order.save(update_fields=['status'])
            elif action == 'reject':
                return_request.status = 'rejected'
                order.status = 'delivered'
                order.save(update_fields=['status'])
            elif action == 'complete':
                return_request.status = 'completed'
                order.status = 'returned'
                order.save(update_fields=['status'])

                if order.payment_status in ['paid', 'wallet', 'cod']:
                    from apps.wallets.services import credit_refund
                    credit_refund(
                        order,
                        'return',
                        order.total_amount,
                        admin_comment or 'Return received and verified',
                    )
                    order.payment_status = 'refunded'
                    order.save(update_fields=['payment_status'])

                release_order_items(order, clear_reservation=True)

            return_request.admin_comment = admin_comment
            return_request.save(update_fields=['status', 'admin_comment', 'updated_at'])

        return Response(AdminOrderSerializer(order, context={'request': request}).data)


class CustomerReturnsListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from django.db.models import Q
        orders = Order.objects.filter(
            user=request.user
        ).filter(
            Q(return_request__isnull=False) | Q(cancellation__isnull=False) | Q(status__in=['return_requested', 'returned', 'cancelled'])
        ).select_related(
            'address', 'return_request', 'cancellation'
        ).prefetch_related(
            'items__product', 'items__combo_offer'
        ).order_by('-created_at')

        return Response(OrderSerializer(orders, many=True, context={'request': request}).data)



VALID_PAYMENT_METHODS = {'cod', 'wallet', 'razorpay'}

ORDER_STATUS_TRANSITIONS = {
    'pending': {'confirmed', 'shipped', 'out_for_delivery', 'delivered', 'cancelled'},
    'payment_failed': {'cancelled'},
    'confirmed': {'shipped', 'out_for_delivery', 'delivered', 'cancelled'},
    'shipped': {'out_for_delivery', 'delivered'},
    'out_for_delivery': {'delivered'},
    'delivered': {'return_requested'},
    'cancelled': set(),
    'return_requested': set(),
    'returned': set(),
}


def mark_order_items_sold(order):
    """Mark all products and combo offers in the order as sold after payment is confirmed."""
    with transaction.atomic():
        for item in order.items.select_related('product', 'combo_offer').all():
            if item.product_id:
                Product.objects.filter(pk=item.product_id).update(
                    status='sold',
                    reserved_until=None,
                    reserved_by=None,
                    updated_at=timezone.now(),
                )
            elif item.combo_offer_id:
                ComboOffer.objects.filter(pk=item.combo_offer_id).update(
                    status='sold',
                    reserved_until=None,
                    reserved_by=None,
                    updated_at=timezone.now(),
                )


def release_order_items(order, clear_reservation=True):
    """Release all products and combo offers in the order back to active if payment is not completed or order cancelled."""
    with transaction.atomic():
        for item in order.items.select_related('product', 'combo_offer').all():
            if item.product_id:
                fields = {'status': 'active', 'updated_at': timezone.now()}
                if clear_reservation:
                    fields['reserved_until'] = None
                    fields['reserved_by'] = None
                Product.objects.filter(pk=item.product_id).update(**fields)
            elif item.combo_offer_id:
                fields = {'status': 'active', 'updated_at': timezone.now()}
                if clear_reservation:
                    fields['reserved_until'] = None
                    fields['reserved_by'] = None
                ComboOffer.objects.filter(pk=item.combo_offer_id).update(**fields)


def mark_order_items_reserved(order):
    """Keep failed-payment items reserved and preserve their existing expiry."""
    with transaction.atomic():
        for item in order.items.select_related('product', 'combo_offer').all():
            if item.product_id:
                product = item.product
                if (
                    product.reserved_by_id == order.user_id
                    and product.reserved_until
                    and product.reserved_until > timezone.now()
                ):
                    Product.objects.filter(pk=product.pk).update(
                        status='archived',
                        updated_at=timezone.now(),
                    )
            elif item.combo_offer_id:
                offer = item.combo_offer
                if (
                    offer.reserved_by_id == order.user_id
                    and offer.reserved_until
                    and offer.reserved_until > timezone.now()
                ):
                    ComboOffer.objects.filter(pk=offer.pk).update(
                        status='archived',
                        updated_at=timezone.now(),
                    )


class CheckoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        address_id = request.data.get('address_id')
        payment_method = request.data.get('payment_method', 'cod')

        if payment_method not in VALID_PAYMENT_METHODS:
            return Response(
                {'detail': 'Invalid payment method.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        address = get_object_or_404(
            Address, pk=address_id, user=request.user
        )

        release_expired_reservations(request.user)

        cart, _ = Cart.objects.get_or_create(user=request.user)
        cart_items = list(
            cart.items.select_related('product', 'combo_offer').all()
        )

        if not cart_items:
            return Response(
                {'detail': 'Your cart is empty.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        items_subtotal = sum(
            (
                item.product.price if item.product_id
                else item.combo_offer.offer_price
            )
            for item in cart_items
        )
        shipping_charge = sum(
            (
                (item.product.shipment_charge or 0) if item.product_id
                else 0
            )
            for item in cart_items
        )
        total = items_subtotal + shipping_charge

        is_cod = payment_method == 'cod'

        try:
            with transaction.atomic():
                order = Order.objects.create(
                    user=request.user,
                    address=address,
                    total_amount=total,
                    shipment_charge=shipping_charge,
                    payment_method=payment_method,
                    payment_status='cod' if payment_method == 'cod' else 'pending',
                    status='confirmed' if is_cod else 'pending',
                )

                for item in cart_items:
                    if item.product_id:
                        OrderItem.objects.create(
                            order=order,
                            product=item.product,
                            product_name_snapshot=item.product.name,
                            price=item.product.price,
                            shipment_charge=item.product.shipment_charge or 0,
                        )
                        product = Product.objects.select_for_update().get(
                            pk=item.product_id
                        )
                        if is_cod:
                            product.status = 'sold'
                            product.reserved_until = None
                            product.reserved_by = None
                        else:
                            # In user's cart pending payment: keep archived and reserved
                            product.status = 'archived'
                            product.reserved_by = request.user
                            product.reserved_until = timezone.now() + timedelta(minutes=30)
                        product.save(update_fields=[
                            'status', 'reserved_until', 'reserved_by',
                            'updated_at',
                        ])
                    else:
                        OrderItem.objects.create(
                            order=order,
                            combo_offer=item.combo_offer,
                            combo_offer_title_snapshot=item.combo_offer.title,
                            price=item.combo_offer.offer_price,
                        )
                        offer = ComboOffer.objects.select_for_update().get(
                            pk=item.combo_offer_id
                        )
                        if is_cod:
                            offer.status = 'sold'
                            offer.reserved_until = None
                            offer.reserved_by = None
                        else:
                            # In user's cart pending payment: keep archived and reserved
                            offer.status = 'archived'
                            offer.reserved_by = request.user
                            offer.reserved_until = timezone.now() + timedelta(minutes=30)
                        offer.save(update_fields=[
                            'status', 'reserved_until', 'reserved_by',
                            'updated_at',
                        ])

                # COD orders are placed immediately; online orders stay in the cart until paid.
                if is_cod:
                    cart.items.all().delete()

                razorpay_data = None
                if payment_method == 'razorpay':
                    if not (settings.RAZORPAY_KEY_ID
                            and settings.RAZORPAY_KEY_SECRET):
                        raise ValueError(
                            'Razorpay is not configured on the server.'
                        )

                    amount_paise = int((total * 100).to_integral_value())
                    rz_response = requests.post(
                        'https://api.razorpay.com/v1/orders',
                        auth=(
                            settings.RAZORPAY_KEY_ID,
                            settings.RAZORPAY_KEY_SECRET,
                        ),
                        json={
                            'amount': amount_paise,
                            'currency': 'INR',
                            'receipt': f'order_{order.id}',
                            'payment_capture': 1,
                        },
                        timeout=15,
                    )
                    if rz_response.status_code not in (200, 201):
                        raise ValueError(
                            'Could not create Razorpay order.'
                        )

                    rz_order = rz_response.json()
                    order.razorpay_order_id = rz_order.get('id')
                    order.save(update_fields=['razorpay_order_id'])

                    for item in order.items.select_related('product', 'combo_offer').all():
                        if item.product_id:
                            Product.objects.filter(pk=item.product_id).update(
                                status='archived',
                                reserved_by=order.user,
                                reserved_until=timezone.now() + timedelta(minutes=30),
                                updated_at=timezone.now(),
                            )
                        elif item.combo_offer_id:
                            ComboOffer.objects.filter(pk=item.combo_offer_id).update(
                                status='archived',
                                reserved_by=order.user,
                                reserved_until=timezone.now() + timedelta(minutes=30),
                                updated_at=timezone.now(),
                            )

                    razorpay_data = {
                        'key_id': settings.RAZORPAY_KEY_ID,
                        'order_id': rz_order.get('id'),
                        'amount': amount_paise,
                        'currency': 'INR',
                    }

        except ValueError as error:
            return Response(
                {'detail': str(error)},
                status=status.HTTP_400_BAD_REQUEST
            )

        response_data = OrderSerializer(order, context={'request': request}).data
        if razorpay_data:
            response_data['razorpay'] = razorpay_data

        return Response(response_data, status=status.HTTP_201_CREATED)


class VerifyRazorpayPaymentView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        order = get_object_or_404(
            Order, pk=pk, user=request.user
        )

        payment_id = request.data.get('razorpay_payment_id')
        order_id = request.data.get('razorpay_order_id')
        signature = request.data.get('razorpay_signature')

        if not all([payment_id, order_id, signature]):
            return Response(
                {'detail': 'Missing Razorpay payment details.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        if order.razorpay_order_id and order_id != order.razorpay_order_id:
            return Response(
                {'detail': 'Razorpay order mismatch.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        if not settings.RAZORPAY_KEY_SECRET:
            return Response(
                {'detail': 'Razorpay is not configured on the server.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        expected_signature = hmac.new(
            settings.RAZORPAY_KEY_SECRET.encode('utf-8'),
            f'{order_id}|{payment_id}'.encode('utf-8'),
            hashlib.sha256,
        ).hexdigest()

        if not hmac.compare_digest(expected_signature, signature):
            order.payment_status = 'failed'
            order.status = 'payment_failed'
            order.save(update_fields=['payment_status', 'status'])
            mark_order_items_reserved(order)
            return Response(
                {'detail': 'Payment verification failed.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        order.razorpay_payment_id = payment_id
        order.razorpay_signature = signature
        order.payment_status = 'paid'
        order.status = 'confirmed'
        order.save(update_fields=[
            'razorpay_payment_id', 'razorpay_signature',
            'payment_status', 'status',
        ])

        # Payment confirmed: mark product and combo offers as sold
        mark_order_items_sold(order)

        # Clear cart now that payment is confirmed
        CartItem.objects.filter(cart__user=order.user).delete()

        return Response(
            {'detail': 'Payment verified successfully.', 'order': OrderSerializer(order, context={'request': request}).data},
            status=status.HTTP_200_OK
        )


class RetryPaymentView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        order = get_object_or_404(Order, pk=pk, user=request.user)

        if order.payment_status == 'paid':
            return Response(
                {'detail': 'This order has already been paid.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        release_expired_reservations(request.user)

        cart_items = CartItem.objects.filter(
            cart__user=request.user
        ).select_related('product', 'combo_offer')
        for item in order.items.select_related('product', 'combo_offer').all():
            if item.product_id:
                cart_item = cart_items.filter(product_id=item.product_id).first()
                if not cart_item:
                    return Response(
                        {'detail': 'This item is no longer available in your cart. Add it again before retrying payment.'},
                        status=status.HTTP_409_CONFLICT,
                    )
                if item.product.status == 'archived':
                    if (
                        item.product.reserved_by_id != request.user.id
                        or not item.product.reserved_until
                        or item.product.reserved_until <= timezone.now()
                    ):
                        return Response(
                            {'detail': 'This item is no longer available in your cart. Add it again before retrying payment.'},
                            status=status.HTTP_409_CONFLICT,
                        )
                elif item.product.status != 'active':
                    return Response(
                        {'detail': 'This item is no longer available. Add it again before retrying payment.'},
                        status=status.HTTP_409_CONFLICT,
                    )
            elif item.combo_offer_id:
                cart_item = cart_items.filter(combo_offer_id=item.combo_offer_id).first()
                if not cart_item:
                    return Response(
                        {'detail': 'This item is no longer available in your cart. Add it again before retrying payment.'},
                        status=status.HTTP_409_CONFLICT,
                    )
                if item.combo_offer.status == 'archived':
                    if (
                        item.combo_offer.reserved_by_id != request.user.id
                        or not item.combo_offer.reserved_until
                        or item.combo_offer.reserved_until <= timezone.now()
                    ):
                        return Response(
                            {'detail': 'This item is no longer available in your cart. Add it again before retrying payment.'},
                            status=status.HTTP_409_CONFLICT,
                        )
                elif item.combo_offer.status != 'active':
                    return Response(
                        {'detail': 'This item is no longer available. Add it again before retrying payment.'},
                        status=status.HTTP_409_CONFLICT,
                    )

        payment_method = request.data.get('payment_method', order.payment_method)
        if payment_method not in VALID_PAYMENT_METHODS:
            return Response(
                {'detail': 'Invalid payment method.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        order.payment_method = payment_method
        order.payment_status = 'pending'
        order.status = 'pending'
        order.save(update_fields=['payment_method', 'payment_status', 'status'])

        razorpay_data = None
        if payment_method == 'razorpay':
            if not (settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET):
                return Response(
                    {'detail': 'Razorpay is not configured on the server.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            amount_paise = int((order.total_amount * 100).to_integral_value())
            rz_response = requests.post(
                'https://api.razorpay.com/v1/orders',
                auth=(
                    settings.RAZORPAY_KEY_ID,
                    settings.RAZORPAY_KEY_SECRET,
                ),
                json={
                    'amount': amount_paise,
                    'currency': 'INR',
                    'receipt': f'order_{order.id}_retry',
                    'payment_capture': 1,
                },
                timeout=15,
            )
            if rz_response.status_code not in (200, 201):
                return Response(
                    {'detail': 'Could not create Razorpay order.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            rz_order = rz_response.json()
            order.razorpay_order_id = rz_order.get('id')
            order.save(update_fields=['razorpay_order_id'])

            now = timezone.now()
            for item in order.items.select_related('product', 'combo_offer').all():
                if item.product_id:
                    Product.objects.filter(pk=item.product_id).update(
                        status='archived',
                        reserved_by=order.user,
                        reserved_until=now + timedelta(minutes=30),
                        updated_at=now,
                    )
                elif item.combo_offer_id:
                    ComboOffer.objects.filter(pk=item.combo_offer_id).update(
                        status='archived',
                        reserved_by=order.user,
                        reserved_until=now + timedelta(minutes=30),
                        updated_at=now,
                    )

            razorpay_data = {
                'key_id': settings.RAZORPAY_KEY_ID,
                'order_id': rz_order.get('id'),
                'amount': amount_paise,
                'currency': 'INR',
            }

        response_data = OrderSerializer(order, context={'request': request}).data
        if razorpay_data:
            response_data['razorpay'] = razorpay_data

        return Response(response_data, status=status.HTTP_200_OK)


class MarkPaymentFailedView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        order = get_object_or_404(Order, pk=pk, user=request.user)

        if order.payment_status == 'paid':
            return Response(
                {'detail': 'This order has already been paid.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            order.payment_status = 'failed'
            order.status = 'payment_failed'
            order.save(update_fields=['payment_status', 'status'])
            mark_order_items_reserved(order)

        return Response(
            OrderSerializer(order, context={'request': request}).data,
            status=status.HTTP_200_OK,
        )



class OrderDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        order = get_object_or_404(Order, pk=pk, user=request.user)
        return Response(OrderSerializer(order, context={'request': request}).data)


class OrderListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        orders = Order.objects.filter(user=request.user).select_related(
            'address'
        ).prefetch_related(
            'items__product', 'items__combo_offer'
        ).order_by('-created_at')
        return Response(OrderSerializer(orders, many=True, context={'request': request}).data)


class AdminOrderListView(APIView):
    permission_classes = [IsStoreAdmin]

    def get(self, request):
        sort_options = {
            'newest': ('-created_at', '-id'),
            'oldest': ('created_at', 'id'),
            'highest_total': ('-total_amount', '-created_at', '-id'),
            'lowest_total': ('total_amount', '-created_at', '-id'),
        }
        sort_by = request.query_params.get('sort', 'newest')
        ordering = sort_options.get(sort_by)
        if ordering is None:
            return Response(
                {'detail': 'Invalid order sort option.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        orders = Order.objects.select_related('user', 'address').prefetch_related(
            'items__product', 'items__combo_offer'
        )
        search = request.query_params.get('search', '').strip()
        status_filter = request.query_params.get('status', '').strip()
        payment_filter = request.query_params.get('payment_method', '').strip()

        if search:
            from django.db.models import Q
            query = (
                Q(user__username__icontains=search)
                | Q(user__email__icontains=search)
                | Q(items__product__name__icontains=search)
                | Q(items__combo_offer__title__icontains=search)
            )
            if search.isdigit():
                query |= Q(id=int(search))
            orders = orders.filter(query).distinct()
        if status_filter in dict(Order.STATUS_CHOICES):
            orders = orders.filter(status=status_filter)
        if payment_filter in dict(Order.PAYMENT_METHOD_CHOICES):
            orders = orders.filter(payment_method=payment_filter)

        metrics = {
            'total': orders.count(),
            'pending': orders.filter(status='pending').count(),
            'processing': orders.filter(
                status__in=['confirmed', 'shipped', 'out_for_delivery']
            ).count(),
            'revenue': orders.exclude(
                status__in=['cancelled', 'payment_failed']
            ).exclude(payment_status='failed').aggregate(
                total=Sum('total_amount')
            )['total'] or 0,
        }
        orders = orders.order_by(*ordering)

        paginator = StorePageNumberPagination()
        page = paginator.paginate_queryset(orders, request, view=self)
        serialized_orders = AdminOrderSerializer(
            page,
            many=True,
            context={'request': request},
        ).data
        response = paginator.get_paginated_response(serialized_orders)
        response.data['metrics'] = metrics
        return response


class AdminOrderDetailView(APIView):
    permission_classes = [IsStoreAdmin]

    def patch(self, request, pk):
        with transaction.atomic():
            order = get_object_or_404(
                Order.objects.select_for_update().select_related('user', 'address').prefetch_related(
                    'items__product', 'items__combo_offer'
                ),
                pk=pk,
            )
            update_fields = []
            new_status = request.data.get('status')
            new_payment_status = request.data.get('payment_status')
            create_return_request = False
            return_reason = ''

            if new_status is not None:
                if new_status not in dict(Order.STATUS_CHOICES):
                    return Response({'detail': 'Invalid order status.'}, status=status.HTTP_400_BAD_REQUEST)
                allowed_transitions = ORDER_STATUS_TRANSITIONS.get(order.status, set())
                if new_status != order.status and new_status not in allowed_transitions:
                    return Response(
                        {'detail': f'Order status cannot change from {order.status} to {new_status}.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if new_status == 'return_requested':
                    existing_return = OrderReturn.objects.filter(order=order).exists()
                    if not existing_return:
                        raw_return_reason = request.data.get('return_reason')
                        return_reason = raw_return_reason.strip() if isinstance(raw_return_reason, str) else ''
                        if not return_reason:
                            return Response(
                                {'detail': 'A reason is required to create a return request.'},
                                status=status.HTTP_400_BAD_REQUEST,
                            )
                        create_return_request = True
                    elif new_status != order.status:
                        return Response(
                            {'detail': 'A return request already exists for this order.'},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                order.status = new_status
                update_fields.append('status')
            if new_payment_status is not None:
                if new_payment_status not in dict(Order.PAYMENT_STATUS_CHOICES):
                    return Response({'detail': 'Invalid payment status.'}, status=status.HTTP_400_BAD_REQUEST)
                order.payment_status = new_payment_status
                update_fields.append('payment_status')

            tracking_fields = (
                'carrier_name',
                'tracking_number',
                'tracking_url',
                'estimated_delivery_date',
            )
            tracking_data = {
                field: request.data[field]
                for field in tracking_fields
                if field in request.data
            }
            if tracking_data:
                tracking_serializer = AdminOrderTrackingSerializer(
                    order,
                    data=tracking_data,
                    partial=True,
                )
                if not tracking_serializer.is_valid():
                    return Response(tracking_serializer.errors, status=status.HTTP_400_BAD_REQUEST)
                for field, value in tracking_serializer.validated_data.items():
                    setattr(order, field, value)
                    update_fields.append(field)

            if not update_fields:
                return Response({'detail': 'Choose order details to update.'}, status=status.HTTP_400_BAD_REQUEST)

            order.save(update_fields=update_fields)
            if create_return_request:
                OrderReturn.objects.create(
                    order=order,
                    reason=return_reason,
                    status='pending',
                )

            if 'status' in update_fields or 'payment_status' in update_fields:
                # Set product sold after payment is confirmed or order confirmed; release if cancelled or returned or failed
                if order.payment_status == 'paid' or order.status in (
                    'confirmed',
                    'shipped',
                    'out_for_delivery',
                    'delivered',
                ):
                    mark_order_items_sold(order)
                    CartItem.objects.filter(cart__user=order.user).delete()
                elif order.status in ('cancelled', 'returned') or order.payment_status == 'failed':
                    release_order_items(order, clear_reservation=True)
                    if order.status == 'cancelled' and not OrderCancellation.objects.filter(order=order).exists():
                        OrderCancellation.objects.create(order=order, reason='Cancelled by store admin')

            return Response(AdminOrderSerializer(order, context={'request': request}).data)
