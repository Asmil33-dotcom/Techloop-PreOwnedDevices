import api from './api';


export async function getWishlist() {
    const items = [];
    const apiBase = new URL(api.defaults.baseURL);
    let nextUrl = new URL('wishlist/', api.defaults.baseURL);
    const visitedUrls = new Set();

    while (nextUrl) {
        if (visitedUrls.has(nextUrl.href)) {
            throw new Error('The server returned a repeated wishlist page URL.');
        }
        visitedUrls.add(nextUrl.href);

        const response = await api.get(nextUrl.href);
        const data = response.data;

        if (Array.isArray(data)) {
            return [...items, ...data];
        }

        if (!Array.isArray(data?.results)) {
            throw new Error('The server returned an invalid wishlist response.');
        }

        items.push(...data.results);
        if (!data.next) {
            nextUrl = null;
            continue;
        }

        const pageUrl = new URL(data.next, api.defaults.baseURL);
        const wishlistPath = `${apiBase.pathname}wishlist/`;
        if (pageUrl.origin !== apiBase.origin || !pageUrl.pathname.startsWith(wishlistPath)) {
            throw new Error('The server returned an invalid wishlist page URL.');
        }
        nextUrl = pageUrl;
    }

    return items;
}


export async function addProductToWishlist(productId) {
    const response = await api.post('wishlist/', { product_id: productId });
    return response.data;
}


export async function removeProductFromWishlist(productId) {
    await api.delete(`wishlist/${productId}/`);
}
