import api from './api';

export async function getCart() {
    const response = await api.get('cart/');
    return response.data;
}

export async function addProductToCart(productId) {
    const response = await api.post('cart/items/', {
        product_id: productId
    });
    return response.data;
}

export async function addComboOfferToCart(offerId) {
    const response = await api.post('cart/items/', {
        combo_offer_id: offerId
    });
    return response.data;
}

export async function removeCartItem(itemId) {
    await api.delete(`cart/items/${itemId}/`);
}
