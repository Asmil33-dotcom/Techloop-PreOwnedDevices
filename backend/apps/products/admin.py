from django.contrib import admin

from .models import Category, Product, ProductImage


class ProductImageInline(admin.TabularInline):
    model = ProductImage
    extra = 1
    fields = ('image', 'is_primary')


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ('id', 'name', 'is_active', 'created_at')
    search_fields = ('name',)
    list_filter = ('is_active',)
    readonly_fields = ('created_at', 'updated_at')


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ('id', 'name', 'brand', 'price', 'condition', 'status')
    list_filter = ('status', 'condition', 'category')
    search_fields = ('name', 'brand', 'model')
    list_select_related = ('category', 'created_by')
    readonly_fields = ('created_at', 'updated_at')
    autocomplete_fields = ('category', 'created_by')
    inlines = [ProductImageInline]
