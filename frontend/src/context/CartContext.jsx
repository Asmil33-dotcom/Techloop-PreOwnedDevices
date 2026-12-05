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
    const { authLoading, isCustomer, user } = useAuth();
    const [cartItems, setCartItems] = useState([]);
    const [cartCount, setCartCount] = useState(0);
    const [isLoading, setIsLoading] = useState(false);

    const reloadCart = useCallback(async () => {
        if (!isCustomer) {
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
    }, [isCustomer]);

    useEffect(() => {
        if (authLoading || !isCustomer) return;

        let isCurrentEffect = true;
        Promise.resolve().then(() => {
            if (isCurrentEffect) reloadCart();
        });

        return () => {
            isCurrentEffect = false;
        };
    }, [authLoading, isCustomer, reloadCart, user?.id]);

    // Timer to recompute active count and trigger reload once an item's reservation expires
    useEffect(() => {
        if (!isCustomer || cartItems.length === 0) return undefined;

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
    }, [isCustomer, cartItems, reloadCart]);

    const value = {
        cartItems: isCustomer ? cartItems : [],
        cartCount: isCustomer ? cartCount : 0,
        isLoading: isCustomer && isLoading,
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
