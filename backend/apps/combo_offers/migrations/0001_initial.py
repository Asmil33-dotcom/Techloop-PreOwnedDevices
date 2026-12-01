import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        ('catalog', '0006_combooffer_status'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(
            database_operations=[],
            state_operations=[
                migrations.CreateModel(
                    name='ComboOffer',
                    fields=[
                        ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                        ('title', models.CharField(max_length=200)),
                        ('description', models.TextField()),
                        ('original_price', models.DecimalField(decimal_places=2, max_digits=10)),
                        ('offer_price', models.DecimalField(decimal_places=2, max_digits=10)),
                        ('image', models.ImageField(blank=True, null=True, upload_to='combo-offers/')),
                        ('status', models.CharField(choices=[('draft', 'Draft'), ('active', 'Active'), ('sold', 'Sold'), ('archived', 'Archived')], default='active', max_length=20)),
                        ('reserved_until', models.DateTimeField(blank=True, help_text='Temporary cart reservation expiry time.', null=True)),
                        ('created_at', models.DateTimeField(auto_now_add=True)),
                        ('updated_at', models.DateTimeField(auto_now=True)),
                        ('reserved_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='combo_offer_reservations', to=settings.AUTH_USER_MODEL)),
                    ],
                    options={'db_table': 'catalog_combooffer'},
                ),
            ],
        ),
    ]
