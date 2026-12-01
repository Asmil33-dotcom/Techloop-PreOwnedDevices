from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ('catalog', '0006_combooffer_status'),
        ('cart', '0002_repoint_catalog_items'),
        ('wishlist', '0002_repoint_product'),
        ('orders', '0002_repoint_order_item_product'),
        ('reviews', '0002_remove_review_product'),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(
            database_operations=[],
            state_operations=[
                migrations.DeleteModel(name='ProductImage'),
                migrations.DeleteModel(name='Product'),
                migrations.DeleteModel(name='Category'),
                migrations.DeleteModel(name='ComboOffer'),
            ],
        ),
    ]
