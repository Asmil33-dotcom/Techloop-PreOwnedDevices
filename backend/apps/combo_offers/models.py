from django.conf import settings
from django.db import models

from config.image_validators import validate_image_file


class ComboOffer(models.Model):
    STATUS_CHOICES = (
        ('draft', 'Draft'),
        ('active', 'Active'),
        ('sold', 'Sold'),
        ('archived', 'Archived'),
    )

    title = models.CharField(max_length=200)
    description = models.TextField()
    original_price = models.DecimalField(max_digits=10, decimal_places=2)
    offer_price = models.DecimalField(max_digits=10, decimal_places=2)
    image = models.ImageField(
        upload_to='techloop/banners/',
        blank=True,
        null=True,
        validators=[validate_image_file]
    )
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='active'
    )
    reserved_until = models.DateTimeField(
        blank=True,
        null=True,
        help_text='Temporary cart reservation expiry time.'
    )
    reserved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name='combo_offer_reservations',
        blank=True,
        null=True
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'catalog_combooffer'

    def __str__(self):
        return self.title


class ComboOfferImage(models.Model):
    combo_offer = models.ForeignKey(
        ComboOffer,
        on_delete=models.CASCADE,
        related_name='images',
    )
    image = models.ImageField(
        upload_to='techloop/banners/',
        validators=[validate_image_file],
    )
    is_primary = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-is_primary', 'id']

    def __str__(self):
        return f'{self.combo_offer.title} Image'
