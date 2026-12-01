from django.apps import AppConfig


class StoreSchemaConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'apps.store_schema'
    label = 'catalog'