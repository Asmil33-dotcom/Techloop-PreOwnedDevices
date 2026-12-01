import os
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
django.setup()

from apps.products.models import Category, Product
from apps.products.serializers import ProductSerializer

cat, _ = Category.objects.get_or_create(name='__specs_test_cat__')

payload = {
    'category': cat.id,
    'name': '__specs_test_product__',
    'brand': 'TestBrand',
    'model': 'TestModel',
    'description': 'test',
    'price': '1000.00',
    'condition': 'good',
    'specifications': {'battery': '5000 mAh', 'color': '', 'ram': '8 GB', 'rom': ''},
}
ser = ProductSerializer(data=payload)
print('create valid:', ser.is_valid())
if not ser.is_valid():
    print('errors:', ser.errors)
else:
    obj = ser.save()
    print('saved specs:', obj.specifications)

    read = ProductSerializer(Product.objects.get(pk=obj.pk))
    print('read specs:', read.data['specifications'])

    up = ProductSerializer(obj, data={'specifications': {'battery': '', 'color': 'Black', 'ram': '8 GB', 'rom': '128 GB'}}, partial=True)
    print('partial valid:', up.is_valid())
    if up.is_valid():
        up.save()
        print('after clearing battery:', ProductSerializer(Product.objects.get(pk=obj.pk)).data['specifications'])

    up2 = ProductSerializer(obj, data={'specifications': {'battery': '', 'color': '', 'ram': '', 'rom': ''}}, partial=True)
    print('all-empty valid:', up2.is_valid())
    if up2.is_valid():
        up2.save()
        print('after clearing all:', ProductSerializer(Product.objects.get(pk=obj.pk)).data['specifications'])

    obj.delete()

cat.delete()
print('DONE')
