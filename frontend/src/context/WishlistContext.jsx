import { useCallback, useEffect, useState } from 'react';
import { useAuth } from './useAuth';
import { useNotifications } from './NotificationContext';
import { WishlistContext } from './wishlistContext';
import {
    addProductToWishlist,
    getWishlist,
    removeProductFromWishlist
} from '../services/wishlistService';

function getWishlistItems(data) {
    if (Array.isArray(data)) {
        return data;
    }

    if (Array.isArray(data?.results)) {
        return data.results;
    }

    throw new Error('The server returned an invalid wishlist response.');
}

export function WishlistProvider({ children }) {
    const { isAuthenticated, authLoading, user } = useAuth();
    const { notify } = useNotifications();
    const [items, setItems] = useState([]);
    const [itemsOwnerId, setItemsOwnerId] = useState(null);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        if (authLoading) {
            return undefined;
        }

        if (!isAuthenticated) {
            return undefined;
        }

        let isCurrentRequest = true;

        Promise.resolve()
            .then(() => {
                if (!isCurrentRequest) return null;
                setIsLoading(true);
                setError('');
                return getWishlist();
            })
            .then((data) => {
                if (isCurrentRequest && data) {
                    setItems(getWishlistItems(data));
                    setItemsOwnerId(user?.id);
                }
            })
            .catch((loadError) => {
                if (!isCurrentRequest) return;
                console.error('Failed to load wishlist:', loadError);
                setItemsOwnerId(user?.id);
                setError('We couldn’t load your wishlist. Please try again.');
            })
            .finally(() => {
                if (isCurrentRequest) setIsLoading(false);
            });

        return () => {
            isCurrentRequest = false;
        };
    }, [authLoading, isAuthenticated, reloadKey, user?.id]);

    const reloadWishlist = useCallback(() => {
        setIsLoading(true);
        setError('');
        setReloadKey((currentKey) => currentKey + 1);
    }, []);

    const isWishlisted = useCallback((productId) => (
        itemsOwnerId === user?.id &&
        items.some((item) => item.product?.id === productId)
    ), [items, itemsOwnerId, user?.id]);

    const addToWishlist = useCallback(async (productId) => {
        const item = await addProductToWishlist(productId);
        setItemsOwnerId(user?.id);
        setItems((currentItems) => {
            const wishlistItems = itemsOwnerId === user?.id ? currentItems : [];
            if (wishlistItems.some((currentItem) => currentItem.product?.id === productId)) {
                return wishlistItems;
            }
            return [item, ...wishlistItems];
        });
        notify('Saved to your wishlist.');
    }, [itemsOwnerId, notify, user?.id]);

    const removeFromWishlist = useCallback(async (productId, { notifyUser = true } = {}) => {
        await removeProductFromWishlist(productId);
        setItems((currentItems) => currentItems.filter(
            (item) => item.product?.id !== productId
        ));
        if (notifyUser) {
            notify('Removed from your wishlist.');
        }
    }, [notify]);

    const value = {
        items: isAuthenticated && itemsOwnerId === user?.id ? items : [],
        isLoading: authLoading || (
            isAuthenticated &&
            (isLoading || (itemsOwnerId !== user?.id && !error))
        ),
        error: isAuthenticated ? error : '',
        isWishlisted,
        addToWishlist,
        removeFromWishlist,
        reloadWishlist
    };

    return (
        <WishlistContext.Provider value={value}>
            {children}
        </WishlistContext.Provider>
    );
}
