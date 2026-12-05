from rest_framework import generics
from rest_framework.exceptions import ValidationError

from apps.accounts.permissions import IsCustomer
from .models import Profile
from .serializers import ProfileSerializer


# CREATE PROFILE
class CreateProfileView(generics.CreateAPIView):

    serializer_class = ProfileSerializer

    permission_classes = [IsCustomer]

    def perform_create(self, serializer):
        profile, _ = Profile.objects.get_or_create(
            user=self.request.user,
            defaults=serializer.validated_data
        )
        serializer.instance = profile


# VIEW AND UPDATE MY PROFILE
class MyProfileView(generics.RetrieveUpdateAPIView):

    serializer_class = ProfileSerializer

    permission_classes = [IsCustomer]

    def get_object(self):

        try:
            return Profile.objects.get(user=self.request.user)

        except Profile.DoesNotExist:

            raise ValidationError({
                'message': 'We couldn’t find your profile. Please complete it first.'
            })