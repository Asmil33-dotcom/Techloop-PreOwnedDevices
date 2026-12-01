import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('catalog', '0002_product_reserved_until'),
    ]

    operations = [
        migrations.AddField(
            model_name='product',
            name='reserved_by',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='product_reservations',
                to=settings.AUTH_USER_MODEL,
            ),
        ),
    ]
