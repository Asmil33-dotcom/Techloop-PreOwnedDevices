from django.db import models
from django.conf import settings

from config.image_validators import validate_image_file


class Profile(models.Model):

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='profile'
    )

    full_name = models.CharField(
        max_length=150
    )

    image_url = models.URLField(
        max_length=500,
        blank=True,
        null=True
    )

    image = models.FileField(
        upload_to='techloop/profiles/',
        blank=True,
        null=True,
        validators=[validate_image_file]
    )

    def __str__(self):
        return self.full_name
