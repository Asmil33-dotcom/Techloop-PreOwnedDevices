from django.contrib import admin

from .models import ComboOffer


@admin.register(ComboOffer)
class ComboOfferAdmin(admin.ModelAdmin):
    list_display = ('id', 'title', 'original_price', 'offer_price', 'status')
    list_filter = ('status',)
    search_fields = ('title', 'description')
