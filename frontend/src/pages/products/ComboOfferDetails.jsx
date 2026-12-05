import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../../services/api';
import { addComboOfferToCart } from '../../services/comboOfferCart';
import { useNotifications } from '../../context/NotificationContext';
import { useCart } from '../../context/useCart';
import { useAuth } from '../../context/useAuth';
import productPlaceholder from '../../assets/product-placeholder.svg';
import './ComboOfferDetails.css';

function ComboOfferDetails() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { notify } = useNotifications();
    const { reloadCart } = useCart();
    const { isAdmin } = useAuth();
    const [offer, setOffer] = useState(null);
    const [loadedOfferId, setLoadedOfferId] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isAddingToCart, setIsAddingToCart] = useState(false);
    const [error, setError] = useState('');
    const [selectedImage, setSelectedImage] = useState('');
    const [isZoomOpen, setIsZoomOpen] = useState(false);
    const [zoomLevel, setZoomLevel] = useState(1);
    const [hoverPosition, setHoverPosition] = useState({ x: 50, y: 50 });

    useEffect(() => {
        let isCurrentRequest = true;

        api.get(`combo-offers/${id}/`)
            .then((response) => {
                if (isCurrentRequest) {
                    setOffer(response.data);
                    const offerImages = Array.isArray(response.data.images) ? response.data.images : [];
                    const primaryImage = offerImages.find((item) => item.is_primary) || offerImages[0];
                    setSelectedImage(primaryImage?.image || response.data.image || productPlaceholder);
                    setLoadedOfferId(id);
                    setError('');
                }
            })
            .catch((requestError) => {
                console.error('Failed to load combo offer details:', requestError);
                if (isCurrentRequest) {
                    setOffer(null);
                    setError('We couldn’t load this combo offer. It may no longer be available.');
                    setLoadedOfferId(id);
                }
            })
            .finally(() => {
                if (isCurrentRequest) setIsLoading(false);
            });

        return () => {
            isCurrentRequest = false;
        };
    }, [id]);

    function handleImageError(event) {
        const image = event.currentTarget;
        if (image.dataset.fallbackApplied) return;
        image.dataset.fallbackApplied = 'true';
        image.src = productPlaceholder;
    }

    async function handleAddToCart(buyNow = false) {
        setIsAddingToCart(true);
        try {
            const result = await addComboOfferToCart(offer);
            reloadCart();
            if (buyNow) {
                navigate('/cart');
            } else if (result.created) {
                notify('Combo offer added to your cart.');
            } else if (result.renewed) {
                notify('Combo offer reservation renewed.');
            } else {
                notify('This combo offer is already in your cart.', 'info');
            }
        } catch (cartError) {
            console.error('Failed to add combo offer to cart:', cartError);
            notify(
                cartError.response?.data?.message ||
                    cartError.response?.data?.detail ||
                    'We couldn’t add this offer to your cart. Please try again.',
                'error'
            );
        } finally {
            setIsAddingToCart(false);
        }
    }

    if (isLoading || loadedOfferId !== id) {
        return <main className="combo-offer-details-page"><p>Loading offer details…</p></main>;
    }

    if (error || !offer) {
        return (
            <main className="combo-offer-details-page">
                <p className="combo-offer-details-error" role="alert">
                    {error || 'This combo offer isn’t available.'}
                </p>
                <Link className="combo-offer-back-link" to="/#combo-offers">Back to combo offers</Link>
            </main>
        );
    }

    const originalPrice = Number(offer.original_price);
    const offerPrice = Number(offer.offer_price);
    const discount = originalPrice > 0
        ? Math.round((1 - offerPrice / originalPrice) * 100)
        : 0;

    return (
        <main className="combo-offer-details-page">
            <Link className="combo-offer-back-link" to="/#combo-offers">← Back to combo offers</Link>
            <article className="combo-offer-details-card">
                <div className="combo-offer-gallery">
                    <div className="combo-offer-details-image">
                        <button
                            type="button"
                            className="combo-offer-main-image"
                            onClick={() => { setZoomLevel(1); setIsZoomOpen(true); }}
                            onMouseMove={(event) => {
                                const bounds = event.currentTarget.getBoundingClientRect();
                                setHoverPosition({
                                    x: ((event.clientX - bounds.left) / bounds.width) * 100,
                                    y: ((event.clientY - bounds.top) / bounds.height) * 100,
                                });
                            }}
                            aria-label={`Open full-size view of ${offer.title}`}
                        >
                            <img
                                src={selectedImage || offer.image || productPlaceholder}
                                alt={offer.title}
                                onError={handleImageError}
                                style={{ transformOrigin: `${hoverPosition.x}% ${hoverPosition.y}%` }}
                            />
                        </button>
                        {discount > 0 && <span>{discount}% OFF</span>}
                    </div>
                    {Array.isArray(offer.images) && offer.images.length > 1 && (
                        <div className="combo-offer-thumbnails" aria-label="Combo offer images">
                            {offer.images.map((image, index) => (
                                <button
                                    type="button"
                                    key={image.id || image.image}
                                    className={selectedImage === image.image ? 'active' : ''}
                                    onClick={() => setSelectedImage(image.image)}
                                    aria-label={`View combo offer image ${index + 1}`}
                                >
                                    <img src={image.image} alt={`${offer.title} view ${index + 1}`} onError={handleImageError} />
                                </button>
                            ))}
                        </div>
                    )}
                </div>
                <div className="combo-offer-details-content">
                    <p className="combo-offer-details-kicker">LIMITED-TIME OFFER</p>
                    <h1>{offer.title}</h1>
                    <div className="combo-offer-details-prices">
                        <strong>₹{offerPrice.toLocaleString('en-IN')}</strong>
                        <del>₹{originalPrice.toLocaleString('en-IN')}</del>
                    </div>
                    {discount > 0 && (
                        <p className="combo-offer-savings">
                            You save ₹{(originalPrice - offerPrice).toLocaleString('en-IN')}
                        </p>
                    )}
                    <section className="combo-offer-description">
                        <h2>Offer details</h2>
                        <p>{offer.description}</p>
                    </section>
                    {!isAdmin && (
                        <div className="combo-offer-details-actions">
                            <button
                                type="button"
                                onClick={() => handleAddToCart()}
                                disabled={isAddingToCart}
                            >
                                {isAddingToCart ? 'Adding…' : 'Add offer to cart'}
                            </button>
                            <button
                                type="button"
                                className="combo-offer-buy-button"
                                onClick={() => handleAddToCart(true)}
                                disabled={isAddingToCart}
                            >
                                Buy now
                            </button>
                        </div>
                    )}
                </div>
            </article>
            {isZoomOpen && (
                <div className="combo-offer-zoom-backdrop" onMouseDown={(event) => {
                    if (event.target === event.currentTarget) setIsZoomOpen(false);
                }}>
                    <section className="combo-offer-zoom-dialog" role="dialog" aria-modal="true" aria-label={`${offer.title} image viewer`}>
                        <header>
                            <p>{offer.title}</p>
                            <button type="button" onClick={() => setIsZoomOpen(false)} aria-label="Close image zoom">×</button>
                        </header>
                        <div className="combo-offer-zoom-stage">
                            <img
                                src={selectedImage || offer.image || productPlaceholder}
                                alt={offer.title}
                                style={{ width: `${zoomLevel * 100}%` }}
                                onError={handleImageError}
                            />
                        </div>
                        <div className="combo-offer-zoom-controls">
                            <button type="button" onClick={() => setZoomLevel((value) => Math.max(1, value - 0.25))} disabled={zoomLevel <= 1}>−</button>
                            <span>{Math.round(zoomLevel * 100)}%</span>
                            <button type="button" onClick={() => setZoomLevel((value) => Math.min(3, value + 0.25))} disabled={zoomLevel >= 3}>+</button>
                        </div>
                    </section>
                </div>
            )}
        </main>
    );
}

export default ComboOfferDetails;
