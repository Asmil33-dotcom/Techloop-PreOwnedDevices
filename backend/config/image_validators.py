from django.core.exceptions import ValidationError
from PIL import Image, UnidentifiedImageError


MAX_IMAGE_UPLOAD_SIZE = 10 * 1024 * 1024
MAX_IMAGE_PIXELS = 40_000_000
ALLOWED_IMAGE_FORMATS = {'JPEG', 'PNG', 'WEBP', 'AVIF'}


def validate_image_file(uploaded_file):
    if uploaded_file.size > MAX_IMAGE_UPLOAD_SIZE:
        raise ValidationError(
            'Image files must be 10 MB or smaller.',
            code='image_too_large'
        )

    image_format = None
    image_size = None
    try:
        uploaded_file.seek(0)
        with Image.open(uploaded_file) as image:
            image_format = image.format
            image_size = image.size
            image.verify()
    except (
        Image.DecompressionBombError,
        OSError,
        SyntaxError,
        UnidentifiedImageError,
        ValueError,
    ) as error:
        raise ValidationError(
            'Upload a valid image file.',
            code='invalid_image'
        ) from error
    finally:
        uploaded_file.seek(0)

    if image_format not in ALLOWED_IMAGE_FORMATS:
        raise ValidationError(
            'Supported image formats are JPEG, PNG, WebP, and AVIF.',
            code='unsupported_image_format'
        )
    if image_size[0] * image_size[1] > MAX_IMAGE_PIXELS:
        raise ValidationError(
            'Image dimensions are too large.',
            code='image_dimensions_too_large'
        )
