import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { useNotifications } from '../context/NotificationContext';
import { useWishlist } from '../context/useWishlist';
import './WishlistButton.css';

function WishlistButton({ productId, productName = 'product' }) {
    const navigate = useNavigate();
    const { isAuthenticated, isAdmin } = useAuth();
    const { notify } = useNotifications();
    const { isLoading, isWishlisted, addToWishlist, removeFromWishlist } = useWishlist();
    const [isUpdating, setIsUpdating] = useState(false);
    const isSaved = isWishlisted(productId);
    const action = isSaved ? 'Remove' : 'Add';

    if (isAdmin) return null;

    async function handleToggle() {
        if (!isAuthenticated) {
            navigate('/login');
            return;
        }

        setIsUpdating(true);
        try {
            if (isSaved) {
                await removeFromWishlist(productId);
            } else {
                await addToWishlist(productId);
            }
        } catch (wishlistError) {
            const responseData = wishlistError.response?.data;
            const message = typeof responseData === 'string'
                ? responseData
                : responseData?.detail ||
                    responseData?.product_id ||
                    responseData?.message;

            console.error('Failed to update wishlist:', {
                status: wishlistError.response?.status
            });
            notify(
                typeof message === 'string'
                    ? message
                    : 'We couldn’t update your wishlist. Please try again.',
                'error'
            );
        } finally {
            setIsUpdating(false);
        }
    }

    return (
        <button
            type="button"
            className={`wishlist-heart-button${isSaved ? ' is-saved' : ''}`}
            onClick={handleToggle}
            disabled={isUpdating || isLoading}
            aria-label={`${action} ${productName} ${isSaved ? 'from' : 'to'} wishlist`}
            aria-pressed={isSaved}
            title={`${action} ${productName} ${isSaved ? 'from' : 'to'} wishlist`}
        >
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
            </svg>
        </button>
    );
}

export default WishlistButton;
