from rest_framework.permissions import BasePermission


def is_store_admin_user(user):
    return bool(
        user and user.is_authenticated and (
            user.is_staff or
            user.is_superuser or
            getattr(user, 'role', None) == 'admin'
        )
    )


class IsStoreAdmin(BasePermission):
    message = 'Administrator access is required.'

    def has_permission(self, request, view):
        return is_store_admin_user(request.user)


class IsCustomer(BasePermission):
    message = 'Customer access is required.'

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user and user.is_authenticated and
            getattr(user, 'role', None) == 'customer' and
            not is_store_admin_user(user)
        )
