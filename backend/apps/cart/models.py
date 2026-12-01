from django.conf import settings
from django.db import models
from django.db.models import Q


class Cart(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='cart'
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Cart for {self.user}"


class CartItem(models.Model):
    cart = models.ForeignKey(
        Cart,
        on_delete=models.CASCADE,
        related_name='items'
    )
    product = models.ForeignKey(
        'products.Product',
        on_delete=models.CASCADE,
        blank=True,
        null=True,
        related_name='cart_items'
    )
    combo_offer = models.ForeignKey(
        'combo_offers.ComboOffer',
        on_delete=models.CASCADE,
        blank=True,
        null=True,
        related_name='cart_items'
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(product__isnull=False, combo_offer__isnull=True) |
                    Q(product__isnull=True, combo_offer__isnull=False)
                ),
                name='cart_item_has_exactly_one_target'
            ),
            models.UniqueConstraint(
                fields=['cart', 'product'],
                condition=Q(product__isnull=False),
                name='unique_product_per_cart'
            ),
            models.UniqueConstraint(
                fields=['cart', 'combo_offer'],
                condition=Q(combo_offer__isnull=False),
                name='unique_combo_offer_per_cart'
            ),
        ]

    def __str__(self):
        target = self.product or self.combo_offer
        return f"{target} in {self.cart}"
