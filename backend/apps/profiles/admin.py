from django.contrib import admin
from .models import Profile


@admin.register(Profile)
class ProfileAdmin(admin.ModelAdmin):
    list_display = ('id', 'full_name', 'user', 'has_image')
    search_fields = ('full_name', 'user__email', 'user__username')
    list_select_related = ('user',)

    @admin.display(boolean=True, description='Profile image')
    def has_image(self, obj):
        return bool(obj.image or obj.image_url)
