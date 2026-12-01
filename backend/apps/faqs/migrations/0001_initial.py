from django.db import migrations, models


def add_initial_faqs(apps, schema_editor):
    FAQ = apps.get_model('faqs', 'FAQ')
    faqs = [
        ('About TechLoop', 'What is TechLoop?', 'TechLoop is an online marketplace for quality pre-owned phones, laptops, tablets, accessories, and other tech devices at fair prices.'),
        ('Products', 'Are your pre-owned products checked before sale?', 'Yes. Listed devices are reviewed and checked before they are made available, so you can shop with confidence.'),
        ('Products', 'Does every product include an accessory or warranty?', 'Product-specific accessories and warranty details are shown on each product page. Please review those details before adding the item to your cart.'),
        ('Orders', 'How do I reserve a product?', 'Open the product, review its details, and use the add-to-cart or buy action. Available stock is reserved for a limited time while you complete checkout.'),
        ('Orders', 'Can another customer buy an item while it is in my cart?', 'Reserved items are held for you for the reservation period shown during checkout. After that period ends, uncompleted items return to available stock.'),
        ('Orders', 'How can I check my order status?', 'Sign in to your account and open My Orders or your profile to see order updates and available order details.'),
        ('Payment', 'What payment options are available?', 'Available payment options are displayed during checkout. Use the option shown for your order before confirming payment.'),
        ('Delivery', 'Where do you deliver?', 'TechLoop currently supports delivery across Kerala. Delivery availability and estimated details may appear during checkout.'),
        ('Returns', 'Can I return or cancel an order?', 'If your order is eligible, open the order details and use the available return or cancellation action. Your request must be reviewed before approval.'),
        ('Account', 'Do I need an account to shop?', 'You can browse products without an account, but signing in is recommended for cart, wishlist, checkout, orders, and profile features.'),
        ('Account', 'How do I contact the TechLoop support team?', 'Use the Contact Us page to send your question, mention an order number when applicable, and choose the topic that matches your inquiry.'),
    ]

    for order, (category, question, answer) in enumerate(faqs):
        FAQ.objects.create(
            category=category,
            question=question,
            answer=answer,
            is_active=True,
            display_order=order,
        )


class Migration(migrations.Migration):
    initial = True

    dependencies = []

    operations = [
        migrations.CreateModel(
            name='FAQ',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('category', models.CharField(default='General', max_length=80)),
                ('question', models.CharField(max_length=300)),
                ('answer', models.TextField()),
                ('is_active', models.BooleanField(default=True)),
                ('display_order', models.PositiveIntegerField(default=0)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
            ],
            options={'ordering': ['display_order', '-created_at']},
        ),
        migrations.RunPython(add_initial_faqs, migrations.RunPython.noop),
    ]
