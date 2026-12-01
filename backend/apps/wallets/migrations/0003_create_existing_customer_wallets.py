from django.db import migrations


def create_wallets(apps, schema_editor):
    User = apps.get_model('accounts', 'User')
    Wallet = apps.get_model('wallets', 'Wallet')
    for user in User.objects.filter(role='customer'):
        Wallet.objects.get_or_create(user=user)


def remove_wallets(apps, schema_editor):
    Wallet = apps.get_model('wallets', 'Wallet')
    Wallet.objects.all().delete()


class Migration(migrations.Migration):

    dependencies = [
        ('wallets', '0002_wallettransaction_performed_by'),
        ('accounts', '0005_pendingregistration'),
    ]

    operations = [
        migrations.RunPython(create_wallets, remove_wallets),
    ]
