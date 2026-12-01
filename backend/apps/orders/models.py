from django.db import models
from django.conf import settings


class Order(models.Model):

    STATUS_CHOICES = (
        ('pending', 'Pending'),
        ('payment_failed', 'Payment Failed'),
        ('confirmed', 'Confirmed'),
        ('shipped', 'Shipped'),
        ('out_for_delivery', 'Out for Delivery'),
        ('delivered', 'Delivered'),
        ('cancelled', 'Cancelled'),
        ('return_requested', 'Return Requested'),
        ('returned', 'Returned'),
    )

    PAYMENT_METHOD_CHOICES = (
        ('cod', 'Cash on Delivery'),
        ('upi', 'UPI'),
        ('wallet', 'Wallet'),
        ('razorpay', 'Razorpay'),
    )

    PAYMENT_STATUS_CHOICES = (
        ('pending', 'Pending'),
        ('paid', 'Paid'),
        ('failed', 'Failed'),
        ('cod', 'Cash on Delivery'),
        ('refunded', 'Refunded'),
    )

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='orders'
    )

    address = models.ForeignKey(
        'addresses.Address',
        on_delete=models.PROTECT
    )

    total_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2
    )

    shipment_charge = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=0.00
    )

    carrier_name = models.CharField(max_length=100, blank=True)

    tracking_number = models.CharField(max_length=100, blank=True)

    tracking_url = models.URLField(max_length=500, blank=True)

    estimated_delivery_date = models.DateField(blank=True, null=True)

    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='pending'
    )

    payment_method = models.CharField(
        max_length=20,
        choices=PAYMENT_METHOD_CHOICES,
        default='cod'
    )

    payment_status = models.CharField(
        max_length=20,
        choices=PAYMENT_STATUS_CHOICES,
        default='pending'
    )

    razorpay_order_id = models.CharField(
        max_length=100,
        blank=True,
        null=True
    )

    razorpay_payment_id = models.CharField(
        max_length=100,
        blank=True,
        null=True
    )

    razorpay_signature = models.CharField(
        max_length=255,
        blank=True,
        null=True
    )

    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Order #{self.id}"


class OrderCancellation(models.Model):
    order = models.OneToOneField(
        Order,
        on_delete=models.CASCADE,
        related_name='cancellation'
    )
    reason = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Cancellation for Order #{self.order_id}"


class OrderReturn(models.Model):
    STATUS_CHOICES = (
        ('pending', 'Pending'),
        ('approved', 'Approved'),
        ('rejected', 'Rejected'),
        ('completed', 'Completed'),
    )

    order = models.OneToOneField(
        Order,
        on_delete=models.CASCADE,
        related_name='return_request'
    )
    reason = models.TextField(blank=True, null=True)
    admin_comment = models.TextField(blank=True, null=True)
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='pending'
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Return for Order #{self.order_id}"


class OrderItem(models.Model):

    order = models.ForeignKey(
        Order,
        on_delete=models.CASCADE,
        related_name='items'
    )

    product = models.ForeignKey(
        'products.Product',
        on_delete=models.SET_NULL,
        blank=True,
        null=True
    )

    product_name_snapshot = models.CharField(
        max_length=200,
        blank=True,
        null=True
    )

    combo_offer = models.ForeignKey(
        'combo_offers.ComboOffer',
        on_delete=models.SET_NULL,
        blank=True,
        null=True
    )

    combo_offer_title_snapshot = models.CharField(
        max_length=200,
        blank=True,
        null=True
    )

    price = models.DecimalField(
        max_digits=10,
        decimal_places=2
    )

    shipment_charge = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=0.00
    )

    def __str__(self):
        target = (
            (self.product.name if self.product else None) or
            (self.combo_offer.title if self.combo_offer else None) or
            self.product_name_snapshot or
            self.combo_offer_title_snapshot or
            "Item"
        )
        return f"{target} - Order #{self.order_id}"