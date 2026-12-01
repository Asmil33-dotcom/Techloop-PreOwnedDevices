
from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from .models import EmailOTP, User


@admin.register(User)
class TechLoopUserAdmin(UserAdmin):
    list_display = (
        'email', 'username', 'role', 'is_email_verified',
        'is_staff', 'is_active', 'created_at'
    )
    list_filter = ('role', 'is_email_verified', 'is_staff', 'is_active')
    search_fields = ('email', 'username', 'phone')
    ordering = ('-created_at',)
    readonly_fields = ('created_at', 'last_login', 'date_joined')
    fieldsets = UserAdmin.fieldsets + (
        ('TechLoop account', {
            'fields': ('phone', 'role', 'is_email_verified', 'created_at')
        }),
    )
    add_fieldsets = UserAdmin.add_fieldsets + (
        ('TechLoop account', {'fields': ('email', 'phone', 'role', 'is_email_verified')}),
    )


@admin.register(EmailOTP)
class EmailOTPAdmin(admin.ModelAdmin):
    list_display = ('user', 'purpose', 'is_used', 'attempts', 'expires_at', 'created_at')
    list_filter = ('purpose', 'is_used')
    search_fields = ('user__email',)
    ordering = ('-created_at',)
    readonly_fields = ('user', 'otp_hash', 'purpose', 'expires_at', 'attempts', 'is_used', 'created_at')

    def has_add_permission(self, request):
        return False
