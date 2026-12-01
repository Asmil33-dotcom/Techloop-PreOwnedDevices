from rest_framework import serializers
from .models import FAQ


class FAQSerializer(serializers.ModelSerializer):
    class Meta:
        model = FAQ
        fields = (
            'id', 'category', 'question', 'answer', 'is_active',
            'display_order', 'created_at', 'updated_at',
        )
        read_only_fields = ('id', 'created_at', 'updated_at')

    def validate_question(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Enter a question.')
        return value

    def validate_answer(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Enter an answer.')
        return value
