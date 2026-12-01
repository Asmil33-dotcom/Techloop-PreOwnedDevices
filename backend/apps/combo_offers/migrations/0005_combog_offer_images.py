from django.db import migrations, models
import django.db.models.deletion
import config.image_validators


def copy_existing_images(apps, schema_editor):
    ComboOffer = apps.get_model('combo_offers', 'ComboOffer')
    ComboOfferImage = apps.get_model('combo_offers', 'ComboOfferImage')
    for offer in ComboOffer.objects.exclude(image='').exclude(image__isnull=True):
        if not ComboOfferImage.objects.filter(combo_offer=offer).exists():
            ComboOfferImage.objects.create(
                combo_offer=offer,
                image=offer.image,
                is_primary=True,
            )


class Migration(migrations.Migration):
    dependencies = [
        ('combo_offers', '0002_alter_combooffer_image'),
    ]

    operations = [
        migrations.CreateModel(
            name='ComboOfferImage',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('image', models.ImageField(upload_to='techloop/banners/', validators=[config.image_validators.validate_image_file])),
                ('is_primary', models.BooleanField(default=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('combo_offer', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='images', to='combo_offers.combooffer')),
            ],
            options={'ordering': ['-is_primary', 'id']},
        ),
        migrations.RunPython(copy_existing_images, migrations.RunPython.noop),
    ]
