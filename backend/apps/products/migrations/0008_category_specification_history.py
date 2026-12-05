from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('products', '0007_categoryspecification'),
    ]

    operations = [
        migrations.AlterModelTable(
            name='categoryspecification',
            table='catalog_categoryspecification',
        ),
        migrations.AddField(
            model_name='categoryspecification',
            name='is_active',
            field=models.BooleanField(default=True),
        ),
        migrations.AddField(
            model_name='product',
            name='specification_history',
            field=models.JSONField(
                blank=True,
                default=list,
                help_text='Previous category specification values, retained when a product changes category.'
            ),
        ),
    ]
