from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('catalog', '0001_initial'),
    ]

    operations = [
        migrations.AddField(
            model_name='product',
            name='reserved_until',
            field=models.DateTimeField(blank=True, help_text='Temporary cart reservation expiry time.', null=True),
        ),
    ]
