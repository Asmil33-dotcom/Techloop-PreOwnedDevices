from rest_framework import serializers
from .models import Profile


class ProfileSerializer(serializers.ModelSerializer):

    user_id = serializers.IntegerField(
        source='user.id',
        read_only=True
    )

    class Meta:

        model = Profile

        fields = [
            'id',
            'user_id',
            'full_name',
            'image_url',
            'image',
            'image',
        ]

        read_only_fields = [
            'id',
            'user_id',
        ]
