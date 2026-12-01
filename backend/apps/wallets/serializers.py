from decimal import Decimal

from rest_framework import serializers

from apps.accounts.models import User
from .models import Wallet, WalletTransaction, Refund


class WalletTransactionSerializer(serializers.ModelSerializer):
    class Meta:
        model = WalletTransaction
        fields = [
            'id',
            'transaction_type',
            'amount',
            'description',
            'reference_type',
            'reference_id',
            'status',
            'created_at',
        ]
        read_only_fields = fields


class WalletSerializer(serializers.ModelSerializer):
    total_refunds = serializers.SerializerMethodField()
    total_credits = serializers.SerializerMethodField()
    total_debits = serializers.SerializerMethodField()
    transactions = WalletTransactionSerializer(many=True, read_only=True)

    class Meta:
        model = Wallet
        fields = [
            'id',
            'available_balance',
            'total_refunds',
            'total_credits',
            'total_debits',
            'created_at',
            'updated_at',
            'transactions',
        ]
        read_only_fields = fields

    def get_completed_transactions(self, wallet):
        return wallet.transactions.filter(status='completed')

    def get_total_refunds(self, wallet):
        return sum(
            (item.amount for item in self.get_completed_transactions(wallet).filter(transaction_type='refund')),
            0,
        )

    def get_total_credits(self, wallet):
        return sum(
            (item.amount for item in self.get_completed_transactions(wallet).filter(transaction_type__in=['credit', 'manual_adjustment'])),
            0,
        )

    def get_total_debits(self, wallet):
        return sum(
            (item.amount for item in self.get_completed_transactions(wallet).filter(transaction_type__in=['debit', 'purchase'])),
            0,
        )


class AdminWalletSerializer(WalletSerializer):
    customer_name = serializers.SerializerMethodField()
    customer_email = serializers.EmailField(source='user.email', read_only=True)
    customer_phone = serializers.CharField(source='user.phone', read_only=True)

    class Meta(WalletSerializer.Meta):
        fields = [
            'id',
            'available_balance',
            'total_refunds',
            'total_credits',
            'total_debits',
            'created_at',
            'updated_at',
            'transactions',
            'customer_name',
            'customer_email',
            'customer_phone',
        ]

    def get_customer_name(self, wallet):
        return wallet.user.get_full_name() or wallet.user.username


class WalletAdjustmentSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=('credit', 'debit'))
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal('0.01'))
    reason = serializers.CharField(max_length=255, trim_whitespace=True)

    def validate_reason(self, value):
        if not value:
            raise serializers.ValidationError('A reason is required.')
        return value


class RefundSerializer(serializers.ModelSerializer):
    class Meta:
        model = Refund
        fields = [
            'id',
            'order',
            'refund_type',
            'amount',
            'status',
            'reason',
            'transaction',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields
