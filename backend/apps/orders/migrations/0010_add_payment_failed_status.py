from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('orders', '0009_alter_order_status'),
    ]

    operations = [
        migrations.AlterField(
            model_name='order',
            name='status',
            field=models.CharField(
                choices=[
                    ('pending', 'Pending'),
                    ('payment_failed', 'Payment Failed'),
                    ('confirmed', 'Confirmed'),
                    ('shipped', 'Shipped'),
                    ('out_for_delivery', 'Out for Delivery'),
                    ('delivered', 'Delivered'),
                    ('cancelled', 'Cancelled'),
                    ('return_requested', 'Return Requested'),
                    ('returned', 'Returned'),
                ],
                default='pending',
                max_length=20,
            ),
        ),
    ]
