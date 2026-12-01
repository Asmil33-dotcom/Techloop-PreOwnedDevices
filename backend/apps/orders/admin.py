from django.contrib import admin
from .models import Order, OrderItem, OrderCancellation, OrderReturn


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    readonly_fields = ('price',)


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):

    list_display = (
        'id',
        'user',
        'total_amount',
        'status',
        'payment_status',
        'created_at'
    )

    list_filter = ('status', 'payment_status')
    search_fields = ('user__email',)
    list_select_related = ('user', 'address')
    readonly_fields = ('created_at',)
    autocomplete_fields = ('user', 'address')

    inlines = [OrderItemInline]


@admin.register(OrderCancellation)
class OrderCancellationAdmin(admin.ModelAdmin):
    list_display = ('order', 'created_at')
    list_select_related = ('order',)
    readonly_fields = ('order', 'reason', 'created_at')
    search_fields = ('order__id', 'reason')


@admin.register(OrderReturn)
class OrderReturnAdmin(admin.ModelAdmin):
    list_display = ('order', 'status', 'created_at', 'updated_at')
    list_filter = ('status',)
    list_select_related = ('order',)
    readonly_fields = ('order', 'reason', 'created_at', 'updated_at')
    fields = ('order', 'reason', 'status', 'admin_comment', 'created_at', 'updated_at')
    search_fields = ('order__id', 'reason', 'admin_comment')

