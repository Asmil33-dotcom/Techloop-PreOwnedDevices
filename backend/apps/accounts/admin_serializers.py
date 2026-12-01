from rest_framework import serializers
from apps.accounts.models import User

class AdminCustomerSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = [
            'id',
            'username',
            'email',
            'phone',
            'role',
            'is_active',
            'is_email_verified',
            'created_at',
        ]
        read_only_fields = ['id', 'created_at']
