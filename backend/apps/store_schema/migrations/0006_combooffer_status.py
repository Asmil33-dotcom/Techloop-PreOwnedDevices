from django.db import migrations, models


def migrate_active_statuses(apps, schema_editor):
    ComboOffer = apps.get_model('catalog', 'ComboOffer')
    ComboOffer.objects.filter(is_active=False).update(status='archived')


def restore_active_flags(apps, schema_editor):
    ComboOffer = apps.get_model('catalog', 'ComboOffer')
    ComboOffer.objects.filter(status='active').update(is_active=True)
    ComboOffer.objects.exclude(status='active').update(is_active=False)


class Migration(migrations.Migration):

    dependencies = [
        ('catalog', '0005_combooffer_reserved_by_combooffer_reserved_until'),
    ]

    operations = [
        migrations.AddField(
            model_name='combooffer',
            name='status',
            field=models.CharField(
                choices=[
                    ('draft', 'Draft'),
                    ('active', 'Active'),
                    ('sold', 'Sold'),
                    ('archived', 'Archived'),
                ],
                default='active',
                max_length=20,
            ),
        ),
        migrations.RunPython(migrate_active_statuses, restore_active_flags),
        migrations.RemoveField(
            model_name='combooffer',
            name='is_active',
        ),
    ]
