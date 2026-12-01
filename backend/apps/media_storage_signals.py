from cloudinary_storage.storage import MediaCloudinaryStorage
from django.db.models.signals import post_delete, post_save, pre_save
from django.dispatch import receiver

from apps.products.models import Category, ProductImage
from apps.profiles.models import Profile
from apps.combo_offers.models import ComboOffer


IMAGE_FIELDS = {
    Category: 'image',
    ProductImage: 'image',
    Profile: 'image',
    ComboOffer: 'image',
}


def _delete_cloudinary_asset(storage, name):
    if (
        name
        and name.startswith('techloop/')
        and isinstance(storage, MediaCloudinaryStorage)
    ):
        storage.delete(name)


def _register_cleanup(model, field_name):
    def capture_previous_name(sender, instance, **kwargs):
        instance._previous_image_name = None
        if instance.pk:
            instance._previous_image_name = (
                sender.objects.filter(pk=instance.pk)
                .values_list(field_name, flat=True)
                .first()
            )

    def delete_replaced_image(sender, instance, **kwargs):
        previous_name = getattr(instance, '_previous_image_name', None)
        current_name = getattr(instance, field_name).name
        if previous_name and previous_name != current_name:
            storage = sender._meta.get_field(field_name).storage
            _delete_cloudinary_asset(storage, previous_name)

    def delete_removed_image(sender, instance, **kwargs):
        image = getattr(instance, field_name)
        _delete_cloudinary_asset(image.storage, image.name)

    pre_save.connect(
        capture_previous_name,
        sender=model,
        weak=False,
        dispatch_uid='capture-{}-image'.format(model._meta.label_lower)
    )
    post_save.connect(
        delete_replaced_image,
        sender=model,
        weak=False,
        dispatch_uid='replace-{}-image'.format(model._meta.label_lower)
    )
    post_delete.connect(
        delete_removed_image,
        sender=model,
        weak=False,
        dispatch_uid='delete-{}-image'.format(model._meta.label_lower)
    )


for image_model, image_field in IMAGE_FIELDS.items():
    _register_cleanup(image_model, image_field)
