from pathlib import Path, PurePosixPath

from django.conf import settings
from django.core.files import File
from django.core.management.base import BaseCommand, CommandError
from django.core.files.storage import default_storage

from apps.combo_offers.models import ComboOffer
from apps.products.models import Category, ProductImage
from apps.profiles.models import Profile


IMAGE_FIELDS = (
    (Category, 'image', 'categories'),
    (ProductImage, 'image', 'products'),
    (Profile, 'image', 'profiles'),
    (ComboOffer, 'image', 'banners'),
)
REMOTE_PREFIX = 'techloop/'


class Command(BaseCommand):
    help = 'Copy existing local media images to Cloudinary without deleting originals.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--apply',
            action='store_true',
            help='Upload files and update database references; otherwise only report.'
        )

    def handle(self, *args, **options):
        apply_changes = options['apply']
        if apply_changes and not all(
            settings.CLOUDINARY_STORAGE.get(key)
            for key in ('CLOUD_NAME', 'API_KEY', 'API_SECRET')
        ):
            raise CommandError(
                'Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and '
                'CLOUDINARY_API_SECRET before applying the migration.'
            )

        media_root = Path(settings.MEDIA_ROOT).resolve()
        pending_count = 0
        migrated_count = 0

        for model, field_name, folder in IMAGE_FIELDS:
            for instance in model.objects.all().iterator():
                image = getattr(instance, field_name)
                stored_name = image.name
                if not stored_name or stored_name.startswith(REMOTE_PREFIX):
                    continue
                if stored_name.startswith(('http://', 'https://')):
                    continue

                relative_path = PurePosixPath(stored_name)
                if relative_path.is_absolute() or '..' in relative_path.parts:
                    raise CommandError(
                        'Unsafe media path on {} {}.'.format(
                            model._meta.label, instance.pk
                        )
                    )

                local_path = media_root.joinpath(*relative_path.parts).resolve()
                try:
                    local_path.relative_to(media_root)
                except ValueError as error:
                    raise CommandError(
                        'Media path escapes MEDIA_ROOT on {} {}.'.format(
                            model._meta.label, instance.pk
                        )
                    ) from error

                if not local_path.is_file():
                    raise CommandError(
                        'Local image is missing for {} {}: {}'.format(
                            model._meta.label, instance.pk, stored_name
                        )
                    )

                pending_count += 1
                if not apply_changes:
                    self.stdout.write(
                        'Would migrate {}: {}'.format(
                            model._meta.label, stored_name
                        )
                    )
                    continue

                target_name = '{}{}/{}'.format(
                    REMOTE_PREFIX,
                    folder,
                    local_path.name
                )
                if default_storage.exists(target_name):
                    cloud_name = target_name
                else:
                    with local_path.open('rb') as source:
                        cloud_name = default_storage.save(
                            target_name,
                            File(source, name=local_path.name)
                        )

                setattr(instance, field_name, cloud_name)
                instance.save(update_fields=[field_name])
                migrated_count += 1
                self.stdout.write(
                    self.style.SUCCESS(
                        'Migrated {}: {}'.format(
                            model._meta.label, stored_name
                        )
                    )
                )

        if apply_changes:
            self.stdout.write(
                self.style.SUCCESS(
                    'Migrated {} image reference(s); local files were retained.'
                    .format(migrated_count)
                )
            )
        else:
            self.stdout.write(
                'Dry run: {} image reference(s) are ready. '
                'Use --apply to upload and update references; local files will '
                'be retained.'.format(pending_count)
            )
