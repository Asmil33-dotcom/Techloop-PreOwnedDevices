import { useCallback, useEffect, useState } from 'react';
import { useAuth } from './useAuth';
import { CartContext } from './cartContext';
import { getCart } from '../services/cartService';

function getActiveReservationCount(items) {
    if (!Array.isArray(items)) return 0;
    const now = Date.now();
    return items.filter((item) => {
        // If the backend provided reservation_valid:
        if (item.reservation_valid === false) return false;

        const reservedUntil = item.product?.reserved_until;
        if (!reservedUntil) return false;

        const expiryTime = new Date(reservedUntil).getTime();
        return !Number.isNaN(expiryTime) && expiryTime > now;
    }).length;
}

export function CartProvider({ children }) {
    const { isAuthenticated, authLoading, user } = useAuth();
    const [cartItems, setCartItems] = useState([]);
    const [cartCount, setCartCount] = useState(0);
    const [isLoading, setIsLoading] = useState(false);

    const reloadCart = useCallback(async () => {
        if (!isAuthenticated) {
            setCartItems([]);
            setCartCount(0);
            return;
        }

        try {
            setIsLoading(true);
            const cartData = await getCart();
            const items = Array.isArray(cartData?.items) ? cartData.items : [];
            setCartItems(items);
            setCartCount(getActiveReservationCount(items));
        } catch (err) {
            console.error('Failed to reload cart count:', err);
        } finally {
            setIsLoading(false);
        }
    }, [isAuthenticated]);

    useEffect(() => {
        if (authLoading) return;
        if (!isAuthenticated) {
            setCartItems([]);
            setCartCount(0);
            return;
        }

        reloadCart();
    }, [authLoading, isAuthenticated, reloadCart, user?.id]);

    // Timer to recompute active count and trigger reload once an item's reservation expires
    useEffect(() => {
        if (!isAuthenticated || cartItems.length === 0) return undefined;

        const interval = setInterval(() => {
            const activeCount = getActiveReservationCount(cartItems);
            setCartCount((currentCount) => {
                if (currentCount !== activeCount) {
                    // Reservation just transitioned from active to expired
                    reloadCart();
                    return activeCount;
                }
                return currentCount;
            });
        }, 1000);

        return () => clearInterval(interval);
    }, [isAuthenticated, cartItems, reloadCart]);

    const value = {
        cartItems,
        cartCount,
        isLoading,
        reloadCart,
        setCartItems,
        setCartCount
    };

    return (
        <CartContext.Provider value={value}>
            {children}
        </CartContext.Provider>
    );
}
