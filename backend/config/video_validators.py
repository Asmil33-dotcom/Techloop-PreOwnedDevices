import os

from django.core.exceptions import ValidationError


MAX_VIDEO_UPLOAD_SIZE = 50 * 1024 * 1024  # 50 MB
ALLOWED_VIDEO_EXTENSIONS = {'.mp4', '.webm', '.mov', '.mkv'}


def validate_video_file(uploaded_file):
    """Validate an uploaded video file by size and extension."""
    if uploaded_file.size > MAX_VIDEO_UPLOAD_SIZE:
        raise ValidationError(
            'Video files must be 50 MB or smaller.',
            code='video_too_large'
        )

    extension = os.path.splitext(uploaded_file.name)[1].lower()
    if extension not in ALLOWED_VIDEO_EXTENSIONS:
        raise ValidationError(
            'Supported video formats are MP4, WebM, MOV, and MKV.',
            code='unsupported_video_format'
        )
