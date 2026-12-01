import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { addProductToCart } from '../../services/cartService';
import { useNotifications } from '../../context/NotificationContext';
import { useWishlist } from '../../context/useWishlist';
import { useCart } from '../../context/useCart';
import productPlaceholder from '../../assets/product-placeholder.svg';
import './Wishlist.css';


function Wishlist() {
    const navigate = useNavigate();
    const { notify } = useNotifications();
    const { items, isLoading, error, removeFromWishlist, reloadWishlist } = useWishlist();
    const { reloadCart } = useCart();
    const [removingProductId, setRemovingProductId] = useState(null);
    const [buyingProductId, setBuyingProductId] = useState(null);

    async function handleRemove(productId) {
        setRemovingProductId(productId);
        try {
            await removeFromWishlist(productId);
        } catch (removeError) {
            console.error('Failed to remove wishlist item:', removeError);
            notify('We couldn’t remove this item. Please try again.', 'error');
        } finally {
            setRemovingProductId(null);
        }
    }

    async function handleBuyNow(product) {
        setBuyingProductId(product.id);

        try {
            const result = await addProductToCart(product.id);
            reloadCart();

            let wishlistRemovalFailed = false;
            try {
                await removeFromWishlist(product.id, { notifyUser: false });
            } catch (removeError) {
                wishlistRemovalFailed = true;
                console.error('Failed to remove purchased product from wishlist:', removeError);
                notify(
                    'The product is in your cart, but we couldn’t remove it from your wishlist.',
                    'error'
                );
            }

            if (!wishlistRemovalFailed) {
                const message = result.renewed
                    ? 'Product reservation renewed.'
                    : result.created
                        ? 'Added to your cart.'
                        : 'This product is already in your cart.';
                notify(message, result.created ? 'success' : 'info');
            }
            navigate('/cart');
        } catch (buyError) {
            console.error('Failed to buy wishlist product:', buyError);
            notify(
                buyError.response?.data?.message ||
                    buyError.response?.data?.detail ||
                    'We couldn’t reserve this product. Please try again.',
                'error'
            );
        } finally {
            setBuyingProductId(null);
        }
    }

    function handleImageError(event) {
        const image = event.currentTarget;
        if (image.dataset.fallbackApplied) return;
        image.dataset.fallbackApplied = 'true';
        image.src = productPlaceholder;
    }

    if (isLoading) {
        return <main className="wishlist-page"><p>Loading your wishlist…</p></main>;
    }

    if (error) {
        return (
            <main className="wishlist-page">
                <p className="wishlist-error" role="alert">{error}</p>
                <button type="button" onClick={reloadWishlist}>Try again</button>
            </main>
        );
    }

    return (
        <main className="wishlist-page">
            <header className="wishlist-heading">
                <h1>Your wishlist</h1>
                <p>Save products you may want to buy later.</p>
            </header>

            {items.length === 0 ? (
                <section className="wishlist-empty">
                    <h2>Your wishlist is empty</h2>
                    <p>Explore the catalog and save products you like.</p>
                    <Link to="/products">Browse products</Link>
                </section>
            ) : (
                <div className="wishlist-grid">
                    {items.map(({ id, product }) => {
                        const images = Array.isArray(product.images) ? product.images : [];
                        const image = images.find((item) => item.is_primary)?.image ||
                            images[0]?.image || productPlaceholder;

                        return (
                            <article className="wishlist-card" key={id}>
                                <img
                                    src={image}
                                    alt={product.name}
                                    onError={handleImageError}
                                />
                                <div className="wishlist-card-content">
                                    <h2>{product.name}</h2>
                                    <p>{[product.brand, product.model].filter(Boolean).join(' · ')}</p>
                                    <strong>₹{Number(product.price).toLocaleString('en-IN')}</strong>
                                    {product.status !== 'active' && (
                                        <span className="wishlist-unavailable">Currently unavailable</span>
                                    )}
                                    <div className="wishlist-actions">
                                        {product.status === 'active' ? (
                                            <Link to={`/products/${product.id}`}>View product</Link>
                                        ) : (
                                            <button
                                                type="button"
                                                className="wishlist-view-button"
                                                disabled
                                            >
                                                View product
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            className="wishlist-buy-button"
                                            onClick={() => handleBuyNow(product)}
                                            disabled={
                                                product.status !== 'active' ||
                                                buyingProductId === product.id ||
                                                removingProductId === product.id
                                            }
                                        >
                                            {buyingProductId === product.id ? 'Reserving…' : 'Buy now'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleRemove(product.id)}
                                            disabled={
                                                removingProductId === product.id ||
                                                buyingProductId === product.id
                                            }
                                        >
                                            {removingProductId === product.id ? 'Removing…' : 'Remove'}
                                        </button>
                                    </div>
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}
        </main>
    );
}


export default Wishlist;
