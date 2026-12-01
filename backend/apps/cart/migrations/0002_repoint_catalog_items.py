import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('cart', '0001_initial'),
        ('products', '0001_initial'),
        ('combo_offers', '0001_initial'),
    ]

    operations = [
        migrations.AlterField(
            model_name='cartitem',
            name='product',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name='cart_items',
                to='products.product'
            ),
        ),
        migrations.AlterField(
            model_name='cartitem',
            name='combo_offer',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name='cart_items',
                to='combo_offers.combooffer'
            ),
        ),
    ]
