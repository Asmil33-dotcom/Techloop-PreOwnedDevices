from django.conf import settings
from django.db import models

from config.image_validators import validate_image_file
from config.storage import TechLoopVideoCloudinaryStorage
from config.video_validators import validate_video_file


class Category(models.Model):
    name = models.CharField(max_length=100, unique=True)
    description = models.TextField(blank=True, null=True)
    image = models.ImageField(
        upload_to='techloop/categories/',
        blank=True,
        null=True,
        validators=[validate_image_file]
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'catalog_category'

    def __str__(self):
        return self.name


class CategorySpecification(models.Model):
    FIELD_TYPE_CHOICES = (
        ('text', 'Text'),
        ('number', 'Number'),
        ('dropdown', 'Dropdown'),
    )

    category = models.ForeignKey(
        Category,
        on_delete=models.CASCADE,
        related_name='specifications'
    )
    name = models.CharField(max_length=100)
    slug = models.SlugField(max_length=100)
    field_type = models.CharField(
        max_length=20,
        choices=FIELD_TYPE_CHOICES,
        default='text'
    )
    is_required = models.BooleanField(default=False)
    options = models.JSONField(default=list, blank=True)
    display_order = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = 'catalog_categoryspecification'
        ordering = ['display_order', 'id']
        constraints = [
            models.UniqueConstraint(
                fields=['category', 'slug'],
                name='unique_category_specification_slug'
            )
        ]

    def __str__(self):
        return f'{self.category.name}: {self.name}'


class Product(models.Model):
    CONDITION_CHOICES = (
        ('like_new', 'Like New'),
        ('excellent', 'Excellent'),
        ('good', 'Good'),
        ('fair', 'Fair'),
    )

    STATUS_CHOICES = (
        ('draft', 'Draft'),
        ('active', 'Active'),
        ('sold', 'Sold'),
        ('archived', 'Archived'),
    )

    category = models.ForeignKey(
        Category,
        on_delete=models.PROTECT,
        related_name='products'
    )
    name = models.CharField(max_length=200)
    brand = models.CharField(max_length=100)
    model = models.CharField(max_length=100)
    description = models.TextField()
    price = models.DecimalField(max_digits=10, decimal_places=2)
    shipment_charge = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=0.00,
        help_text='Shipment or delivery charge in INR.'
    )
    condition = models.CharField(max_length=20, choices=CONDITION_CHOICES)
    warranty = models.CharField(max_length=100, blank=True, null=True)
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='draft'
    )
    reserved_until = models.DateTimeField(
        blank=True,
        null=True,
        help_text='Temporary cart reservation expiry time.'
    )
    reserved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name='product_reservations',
        blank=True,
        null=True
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='created_products'
    )
    video = models.FileField(
        upload_to='techloop/products/videos/',
        storage=TechLoopVideoCloudinaryStorage(),
        blank=True,
        null=True,
        validators=[validate_video_file],
        help_text='Optional product demo or showcase video (MP4, WebM, MOV, MKV — max 50 MB).'
    )
    specifications = models.JSONField(
        blank=True,
        null=True,
        help_text=(
            'Optional technical specifications, e.g. '
            '{"battery": "5000 mAh", "color": "Black", "ram": "8 GB", "rom": "128 GB"}. '
            'Empty entries are not shown on the product details page.'
        )
    )
    specification_history = models.JSONField(
        default=list,
        blank=True,
        help_text='Previous category specification values, retained when a product changes category.'
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'catalog_product'

    def __str__(self):
        return self.name


class ProductImage(models.Model):
    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name='images'
    )
    image = models.ImageField(
        upload_to='techloop/products/',
        validators=[validate_image_file]
    )
    is_primary = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'catalog_productimage'

    def __str__(self):
        return f'{self.product.name} Image'
