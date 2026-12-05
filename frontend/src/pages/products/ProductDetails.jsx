import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getProductById, getProducts } from '../../services/ProductServices';
import { addProductToCart } from '../../services/cartService';
import { useNotifications } from '../../context/NotificationContext';
import { useWishlist } from '../../context/useWishlist';
import { useCart } from '../../context/useCart';
import { useAuth } from '../../context/useAuth';
import WishlistButton from '../../components/WishlistButton';
import './ProductsDetails.css';

function ProductDetails() {
    const { notify } = useNotifications();
    const { isWishlisted, removeFromWishlist } = useWishlist();
    const { reloadCart } = useCart();
    const { isAdmin } = useAuth();
    const { id } = useParams();
    const navigate = useNavigate();
    const [product, setProduct] = useState(null);
    const [relatedProducts, setRelatedProducts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [selectedMedia, setSelectedMedia] = useState({ type: 'image', url: '' });
    const [addingToCart, setAddingToCart] = useState(false);
    const [isZoomOpen, setIsZoomOpen] = useState(false);
    const [zoomLevel, setZoomLevel] = useState(1);
    const [hoverZoomPosition, setHoverZoomPosition] = useState({ x: 50, y: 50 });
    const zoomTriggerRef = useRef(null);
    const zoomCloseButtonRef = useRef(null);
    const hasOpenedZoom = useRef(false);

    useEffect(() => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setLoading(true);
        setError('');

        const fetchProduct = async () => {
            try {
                const data = await getProductById(id);
                setProduct(data);
                const images = Array.isArray(data.images) ? data.images : [];
                const primaryImage = images.find((image) => image.is_primary) || images[0];
                if (primaryImage?.image) {
                    setSelectedMedia({
                        type: 'image',
                        url: primaryImage.image
                    });
                } else if (data.video) {
                    setSelectedMedia({
                        type: 'video',
                        url: data.video
                    });
                } else {
                    setSelectedMedia({
                        type: 'image',
                        url: '/placeholder.png'
                    });
                }
            } catch (err) {
                console.error('Failed to load product details:', err);
                setError('We couldn’t load this product.');
            } finally {
                setLoading(false);
            }
        };

        fetchProduct();
    }, [id]);

    useEffect(() => {
        if (!product) {
            return undefined;
        }

        let isCurrentRequest = true;

        const fetchRelatedProducts = async () => {
            const categoryId = product.category_id ?? product.category?.id ?? product.category;

            if (!categoryId) {
                if (isCurrentRequest) {
                    setRelatedProducts([]);
                }
                return;
            }

            try {
                const response = await getProducts({
                    page_size: 4,
                    ordering: '-created_at',
                    category: categoryId
                });

                const suggestions = Array.isArray(response?.results)
                    ? response.results
                    : Array.isArray(response)
                        ? response
                        : [];

                const filteredSuggestions = suggestions.filter((item) => item.id !== product.id).slice(0, 4);

                if (isCurrentRequest) {
                    setRelatedProducts(filteredSuggestions);
                }
            } catch (relatedError) {
                console.error('Failed to load related products:', relatedError);
                if (isCurrentRequest) {
                    setRelatedProducts([]);
                }
            }
        };

        fetchRelatedProducts();

        return () => {
            isCurrentRequest = false;
        };
    }, [product]);

    useEffect(() => {
        if (!isZoomOpen) {
            if (hasOpenedZoom.current) {
                hasOpenedZoom.current = false;
                zoomTriggerRef.current?.focus();
            }
            return undefined;
        }

        hasOpenedZoom.current = true;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        zoomCloseButtonRef.current?.focus();

        function handleKeyDown(event) {
            if (event.key === 'Escape') setIsZoomOpen(false);
        }

        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.body.style.overflow = previousOverflow;
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isZoomOpen]);

    if (loading) {
        return <h2>Loading product details…</h2>;
    }

    if (error) {
        return <p>{error}</p>;
    }

    if (!product) {
        return <p>This product isn’t available.</p>;
    }

    const productName = product.name || 'Product';
    const productBrand = product.brand || product.model || 'Brand unavailable';
    const productImages = Array.isArray(product.images) && product.images.length
        ? product.images
        : [{ id: 'placeholder', image: '/placeholder.png', is_primary: true }];

    const addToCart = async () => {
        try {
            const result = await addProductToCart(product.id);
            reloadCart();
            if (result.created && isWishlisted(product.id)) {
                try {
                    await removeFromWishlist(product.id, { notifyUser: false });
                } catch (wishlistError) {
                    console.error('Failed to remove carted product from wishlist:', wishlistError);
                    notify('Added to your cart, but we couldn’t remove it from your wishlist.', 'error');
                }
            }
            return result;
        } catch (cartError) {
            notify(
                cartError.response?.data?.message ||
                    cartError.response?.data?.detail ||
                    'This product is no longer available.',
                'error'
            );
            return null;
        }
    };

    const handleAddToCart = async () => {
        setAddingToCart(true);
        try {
            const result = await addToCart();
            if (result?.created) {
                notify('Added to your cart.');
            } else if (result?.renewed) {
                notify('Product reservation renewed.');
            } else if (result && !result.created) {
                notify('This product is already in your cart.', 'info');
            }
            if (result !== null) {
                navigate('/cart');
            }
        } finally {
            setAddingToCart(false);
        }
    };

    const handleBuyNow = async () => {
        setAddingToCart(true);
        try {
            const result = await addToCart();
            if (result !== null) {
                navigate('/cart');
            }
        } finally {
            setAddingToCart(false);
        }
    };

    const hasVideo = Boolean(product.video);
    const hasMultipleMedia = productImages.length > 1 || (productImages.length >= 1 && hasVideo);

    const specificationLabels = {
        battery: 'Battery',
        color: 'Color',
        ram: 'RAM',
        rom: 'ROM (Storage)'
    };
    const productSpecifications = Object.entries(product.specifications || {})
        .map(([specKey, specValue]) => ({
            label: specificationLabels[specKey] || specKey.replace(/_/g, ' ')
                .replace(/^\w/, (character) => character.toUpperCase()),
            value: typeof specValue === 'string' ? specValue.trim() : String(specValue)
        }))
        .filter((specification) => specification.value);

    return (
        <main className="product-details-page">
            <Link className="back-link" to="/products">← Back to products</Link>

            <div className="product-details-card">
                <div className="product-gallery">
                    <div className="details-image-wrap">
                        {selectedMedia.type === 'video' ? (
                            <video
                                key={selectedMedia.url}
                                controls
                                autoPlay
                                playsInline
                                className="details-main-video"
                                src={selectedMedia.url}
                            >
                                Your browser does not support the video tag.
                            </video>
                        ) : (
                            <>
                                <button
                                    type="button"
                                    ref={zoomTriggerRef}
                                    className="details-image-main-button"
                                    onClick={() => {
                                        setZoomLevel(1);
                                        setIsZoomOpen(true);
                                    }}
                                    onMouseMove={(event) => {
                                        const bounds = event.currentTarget.getBoundingClientRect();
                                        setHoverZoomPosition({
                                            x: ((event.clientX - bounds.left) / bounds.width) * 100,
                                            y: ((event.clientY - bounds.top) / bounds.height) * 100,
                                        });
                                    }}
                                    aria-label={`Open full-size view of ${productName} image`}
                                    title="Click to view full size"
                                >
                                    <img
                                        src={selectedMedia.url || productImages[0].image}
                                        alt={productName}
                                        style={{
                                            transformOrigin: `${hoverZoomPosition.x}% ${hoverZoomPosition.y}%`,
                                        }}
                                    />
                                </button>
                            </>
                        )}
                    </div>

                    {hasMultipleMedia && (
                        <div className="product-thumbnails" aria-label="Product media gallery">
                            {productImages.map((image, index) => (
                                <button
                                    type="button"
                                    key={image.id || image.image}
                                    className={selectedMedia.type === 'image' && selectedMedia.url === image.image ? 'active' : ''}
                                    onClick={() => setSelectedMedia({ type: 'image', url: image.image })}
                                    aria-label={`View image ${index + 1}`}
                                >
                                    <img src={image.image} alt={`${productName} view ${index + 1}`} />
                                </button>
                            ))}
                            {hasVideo && (
                                <button
                                    type="button"
                                    className={`video-thumbnail-button ${selectedMedia.type === 'video' ? 'active' : ''}`}
                                    onClick={() => setSelectedMedia({ type: 'video', url: product.video })}
                                    aria-label="Play product video"
                                    title="Product Video"
                                >
                                    <div className="video-thumbnail-inner">
                                        <svg viewBox="0 0 24 24" className="video-play-icon" aria-hidden="true">
                                            <polygon points="5 3 19 12 5 21 5 3" />
                                        </svg>
                                        <span>Video</span>
                                    </div>
                                </button>
                            )}
                        </div>
                    )}
                </div>

                <div className="product-details-info">
                    <div className="product-details-heading">
                        <h1>{productName}</h1>
                        <WishlistButton productId={product.id} productName={productName} />
                    </div>
                    <p className="product-brand">{productBrand}</p>
                    <h2>₹{Number(product.price || 0).toLocaleString('en-IN')}</h2>
                    <div className="product-highlights-badges">
                        {product.category_name && (
                            <span className="category-pill">{product.category_name}</span>
                        )}
                        <span className="condition-tag">{product.condition?.replace(/_/g, ' ') || 'Pre-owned'}</span>
                        {product.warranty && (
                            <span className="warranty-tag">🛡️ {product.warranty}</span>
                        )}
                        <span className="delivery-tag">
                            🚚 {Number(product.shipment_charge || 0) > 0
                                ? `Delivery: ₹${Number(product.shipment_charge).toLocaleString('en-IN')}`
                                : 'Free Delivery'}
                        </span>
                        {product.status === 'sold' && <span className="sold-out-tag">Sold Out</span>}
                        {product.status === 'archived' && <span className="reserved-tag">Temporarily Reserved</span>}
                    </div>
                    <div className="product-description">
                        <h3>About this device</h3>
                        <p>{product.description || 'No product details provided yet.'}</p>
                    </div>
                    {productSpecifications.length > 0 && (
                        <div className="product-specifications">
                            <h3>Specifications</h3>
                            <dl className="specifications-list">
                                {productSpecifications.map((specification) => (
                                    <div className="specification-row" key={specification.label}>
                                        <dt>{specification.label}</dt>
                                        <dd>{specification.value}</dd>
                                    </div>
                                ))}
                            </dl>
                        </div>
                    )}
                    {!isAdmin && (
                        <div className="details-actions">
                            {product.status === 'sold' ? (
                                <button className="details-cart-btn" disabled style={{ opacity: 0.6, cursor: 'not-allowed' }}>
                                    Sold out
                                </button>
                            ) : product.status === 'archived' ? (
                                <button className="details-cart-btn" disabled style={{ opacity: 0.6, cursor: 'not-allowed' }}>
                                    Reserved by another buyer
                                </button>
                            ) : (
                                <>
                                    <button className="details-cart-btn" onClick={handleAddToCart} disabled={addingToCart}>
                                        {addingToCart ? 'Adding…' : 'Add to cart'}
                                    </button>
                                    <button className="details-buy-btn" onClick={handleBuyNow} disabled={addingToCart}>
                                        Buy now
                                    </button>
                                </>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {relatedProducts.length > 0 && (
                <section className="related-products-section" aria-labelledby="related-products-heading">
                    <div className="related-products-header">
                        <h2 id="related-products-heading">Related products</h2>
                        <Link className="related-products-link" to="/products">Browse all</Link>
                    </div>

                    <div className="related-products-grid">
                        {relatedProducts.map((suggestedProduct) => {
                            const suggestedProductName = suggestedProduct.name || 'Product';
                            const suggestionImages = Array.isArray(suggestedProduct.images) ? suggestedProduct.images : [];
                            const suggestionImage = suggestionImages.find((image) => image.is_primary)?.image || suggestionImages[0]?.image || '/placeholder.png';
                            const suggestionPrice = Number(suggestedProduct.price || 0);

                            return (
                                <article className="related-product-card" key={suggestedProduct.id}>
                                    {suggestedProduct.id && (
                                        <WishlistButton
                                            productId={suggestedProduct.id}
                                            productName={suggestedProductName}
                                        />
                                    )}
                                    <Link
                                        className="related-product-image-link"
                                        to={`/products/${suggestedProduct.id}`}
                                    >
                                        <img src={suggestionImage} alt={suggestedProductName} loading="lazy" />
                                    </Link>
                                    <div className="related-product-info">
                                        <h3>{suggestedProductName}</h3>
                                        <p>{[suggestedProduct.brand, suggestedProduct.model].filter(Boolean).join(' · ')}</p>
                                        <strong>₹{suggestionPrice.toLocaleString('en-IN')}</strong>
                                        <Link className="related-product-link" to={`/products/${suggestedProduct.id}`}>
                                            View item
                                        </Link>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                </section>
            )}

            {isZoomOpen && (
                <div
                    className="product-image-zoom-backdrop"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) setIsZoomOpen(false);
                    }}
                >
                    <section
                        className="product-image-zoom-dialog"
                        role="dialog"
                        aria-modal="true"
                        aria-label={`${productName} image viewer`}
                    >
                        <header className="product-image-zoom-header">
                            <p>{productName}</p>
                            <button
                                type="button"
                                ref={zoomCloseButtonRef}
                                onClick={() => setIsZoomOpen(false)}
                                aria-label="Close image zoom"
                            >
                                ×
                            </button>
                        </header>
                        <div className="product-image-zoom-stage">
                            <img
                                src={selectedMedia.url || productImages[0].image}
                                alt={productName}
                                style={{ width: `${zoomLevel * 100}%` }}
                            />
                        </div>
                        <div className="product-image-zoom-controls">
                            <button
                                type="button"
                                onClick={() => setZoomLevel((current) => Math.max(1, current - 0.25))}
                                disabled={zoomLevel <= 1}
                                aria-label="Zoom out"
                            >
                                −
                            </button>
                            <label>
                                <span>Zoom {Math.round(zoomLevel * 100)}%</span>
                                <input
                                    type="range"
                                    min="1"
                                    max="3"
                                    step="0.05"
                                    value={zoomLevel}
                                    onChange={(event) => setZoomLevel(Number(event.target.value))}
                                    aria-label="Image zoom"
                                />
                            </label>
                            <button
                                type="button"
                                onClick={() => setZoomLevel((current) => Math.min(3, current + 0.25))}
                                disabled={zoomLevel >= 3}
                                aria-label="Zoom in"
                            >
                                +
                            </button>
                        </div>
                    </section>
                </div>
            )}
        </main>
    );
}

export default ProductDetails;
