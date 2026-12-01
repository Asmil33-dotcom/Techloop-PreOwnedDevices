from urllib.parse import quote

from django.conf import settings
from cloudinary_storage.storage import MediaCloudinaryStorage, VideoMediaCloudinaryStorage


class TechLoopMediaCloudinaryStorage(MediaCloudinaryStorage):
    def url(self, name):
        if not name.startswith('techloop/'):
            return '{}{}'.format(
                settings.MEDIA_URL,
                quote(name, safe='/')
            )
        return super().url(name)


class TechLoopVideoCloudinaryStorage(VideoMediaCloudinaryStorage):
    """Cloudinary storage for product videos (resource_type='video')."""
    def url(self, name):
        if not name.startswith('techloop/'):
            return '{}{}'.format(
                settings.MEDIA_URL,
                quote(name, safe='/')
            )
        return super().url(name)
