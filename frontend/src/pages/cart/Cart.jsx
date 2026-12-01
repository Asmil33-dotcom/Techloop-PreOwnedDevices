import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import { useNotifications } from '../../context/NotificationContext';
import { useCart } from '../../context/useCart';
import { getCart, removeCartItem } from '../../services/cartService';
import './Cart.css';

function Cart() {
    const { notify } = useNotifications();
    const { isAuthenticated } = useAuth();
    const { reloadCart } = useCart();
    const [cart, setCart] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [currentTime, setCurrentTime] = useState(Date.now());
    const [isRemovingProduct, setIsRemovingProduct] = useState(false);

    const filterActiveItems = useCallback((items) => {
        if (!Array.isArray(items)) return [];
        const now = Date.now();
        return items.filter((item) => {
            if (item.reservation_valid === false) return false;
            const reservedUntil = item.product?.reserved_until;
            if (!reservedUntil) return true;
            const expiry = new Date(reservedUntil).getTime();
            return Number.isNaN(expiry) || expiry > now;
        });
    }, []);

    const loadCart = useCallback(async () => {
        setIsLoading(true);
        setLoadError('');
        try {
            const cartData = await getCart();
            setCart(filterActiveItems(cartData.items));
        } catch (error) {
            setLoadError(
                error.response?.data?.message ||
                    error.response?.data?.detail ||
                    'We couldn’t load your cart. Please try again.'
            );
        } finally {
            setIsLoading(false);
        }
    }, [filterActiveItems]);

    useEffect(() => {
        if (!isAuthenticated) return undefined;
        let isCurrentRequest = true;

        getCart()
            .then((cartData) => {
                if (isCurrentRequest) {
                    setCart(filterActiveItems(cartData.items));
                    setLoadError('');
                }
            })
            .catch((error) => {
                if (isCurrentRequest) {
                    setLoadError(
                        error.response?.data?.message ||
                            error.response?.data?.detail ||
                            'We couldn’t load your cart. Please try again.'
                    );
                }
            })
            .finally(() => {
                if (isCurrentRequest) setIsLoading(false);
            });

        return () => {
            isCurrentRequest = false;
        };
    }, [isAuthenticated, filterActiveItems]);

    // Check every second and automatically remove expired reservations
    useEffect(() => {
        const countdownTimer = window.setInterval(() => {
            const now = Date.now();
            setCurrentTime(now);

            setCart((prevCart) => {
                if (!prevCart || prevCart.length === 0) return prevCart;

                const expired = [];
                const remaining = [];

                for (const item of prevCart) {
                    const reservedUntil = item.product?.reserved_until;
                    if (!reservedUntil) {
                        remaining.push(item);
                        continue;
                    }
                    const expiry = new Date(reservedUntil).getTime();
                    if (!Number.isNaN(expiry) && expiry <= now) {
                        expired.push(item);
                    } else {
                        remaining.push(item);
                    }
                }

                if (expired.length > 0) {
                    expired.forEach((item) => {
                        const name = item.product?.name || 'An item';
                        notify(
                            `Reservation for "${name}" has expired and was automatically removed from your cart.`,
                            'info'
                        );
                    });
                    reloadCart();
                    return remaining;
                }

                return prevCart;
            });
        }, 1000);

        return () => window.clearInterval(countdownTimer);
    }, [notify, reloadCart]);

    const removeProduct = async (item) => {
        setIsRemovingProduct(true);
        try {
            await removeCartItem(item.id);
            setCart((items) => items.filter((cartItem) => cartItem.id !== item.id));
            reloadCart();
        } catch (error) {
            notify(
                error.response?.data?.message ||
                    error.response?.data?.detail ||
                    'We couldn’t remove this item. Please try again.',
                'error'
            );
        } finally {
            setIsRemovingProduct(false);
        }
    };

    // Calculate total
    const subtotal = cart.reduce(
        (total, item) => total + Number(item.product?.price || 0),
        0
    );

    const shippingTotal = cart.reduce(
        (total, item) => total + Number(item.product?.shipment_charge || 0),
        0
    );

    const cartTotal = subtotal + shippingTotal;

    const formatPrice = (price) =>
        `₹${price.toLocaleString('en-IN')}`;

    const formatReservationTime = (reservedUntil) => {
        if (!reservedUntil) return null;
        const remainingMilliseconds = new Date(reservedUntil).getTime() - currentTime;
        if (remainingMilliseconds <= 0) return 'Expiring...';

        const minutes = Math.floor(remainingMilliseconds / 60000);
        const seconds = Math.floor((remainingMilliseconds % 60000) / 1000);
        return `${minutes}:${String(seconds).padStart(2, '0')} remaining`;
    };

    return (
        <div className="cart-page">

            <h1>Shopping Cart</h1>
            <p>Review your items before checkout.</p>

            {!isAuthenticated ? (
                <div className="empty-cart">
                    <h2>Sign in to view your cart.</h2>
                    <Link to="/login">Sign in</Link>
                </div>
            ) : isLoading ? (
                <p>Loading your cart…</p>
            ) : loadError ? (
                <div className="empty-cart" role="alert">
                    <p>{loadError}</p>
                    <button type="button" className="btn btn-primary" onClick={() => loadCart()}>Try again</button>
                </div>
            ) : cart.length === 0 ? (

                <div className="empty-cart">
                    <h2>Your cart is empty.</h2>
                    <p>Browse pre-owned phones, laptops, tablets, and accessories.</p>
                    <Link to="/products">
                        Continue Shopping
                    </Link>
                </div>
            ) : (
                <div className="cart-layout">
                    <div className="cart-items">
                        {cart.map(item => (
                            <div className="cart-item" key={item.id}>
                                <img
                                    src={
                                        item.product.images?.find(
                                            img => img.is_primary
                                        )?.image ||
                                        item.product.images?.[0]?.image ||
                                        '/placeholder.png'
                                    }
                                    alt={item.product.name}
                                />
                                <div className="cart-item-info">
                                    <h3>{item.product.name}</h3>
                                    <p>{item.product.brand}</p>
                                    <h3>
                                        {formatPrice(Number(item.product.price))}
                                    </h3>
                                    <p>Quantity: 1</p>
                                    {item.product?.reserved_until && (
                                        <p className="reservation-timer">
                                            Reserved: {formatReservationTime(item.product.reserved_until)}
                                        </p>
                                    )}
                                    <button
                                        className="remove-btn"
                                        disabled={isRemovingProduct}
                                        onClick={() =>
                                            removeProduct(item)
                                        }
                                    >
                                        {isRemovingProduct ? 'Removing...' : 'Remove'}
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                    <div className="cart-summary">
                        <h2>Order Summary</h2>
                        <div className="summary-row">
                            <span>Items</span>
                            <span>{cart.length}</span>
                        </div>
                        <div className="summary-row">
                            <span>Subtotal</span>
                            <span>{formatPrice(subtotal)}</span>
                        </div>
                        <div className="summary-row">
                            <span>Delivery</span>
                            <span>{shippingTotal > 0 ? formatPrice(shippingTotal) : 'Free'}</span>
                        </div>
                        <hr />
                        <div className="summary-row total">
                            <span>Total</span>
                            <span>{formatPrice(cartTotal)}</span>
                        </div>
                        <button
                            className="checkout-btn"
                            onClick={() => window.location.href = '/checkout'}
                        >
                            Checkout
                        </button>
                        <Link to="/products" className="continue-shopping">
                            Continue Shopping
                        </Link>
                    </div>
                </div>
            )}

        </div>
    );
}
export default Cart;
