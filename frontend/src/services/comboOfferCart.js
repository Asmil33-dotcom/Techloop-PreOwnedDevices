import { addComboOfferToCart as addCartItem } from './cartService';

export async function addComboOfferToCart(offer) {
    return addCartItem(offer.id);
}
