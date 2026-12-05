from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ('products', '0006_product_specifications'),
    ]

    operations = [
        migrations.CreateModel(
            name='CategorySpecification',
            fields=[
                ('id', models.BigAutoField(
                    auto_created=True,
                    primary_key=True,
                    serialize=False,
                    verbose_name='ID'
                )),
                ('name', models.CharField(max_length=100)),
                ('slug', models.SlugField(max_length=100)),
                ('field_type', models.CharField(
                    choices=[
                        ('text', 'Text'),
                        ('number', 'Number'),
                        ('dropdown', 'Dropdown'),
                    ],
                    default='text',
                    max_length=20
                )),
                ('is_required', models.BooleanField(default=False)),
                ('options', models.JSONField(blank=True, default=list)),
                ('display_order', models.PositiveIntegerField(default=0)),
                ('category', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='specifications',
                    to='products.category'
                )),
            ],
            options={
                'ordering': ['display_order', 'id'],
            },
        ),
        migrations.AddConstraint(
            model_name='categoryspecification',
            constraint=models.UniqueConstraint(
                fields=('category', 'slug'),
                name='unique_category_specification_slug'
            ),
        ),
    ]
