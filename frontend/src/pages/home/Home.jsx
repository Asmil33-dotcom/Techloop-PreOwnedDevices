import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getProducts } from '../../services/ProductServices';
import api from '../../services/api';
import { addProductToCart } from '../../services/cartService';
import { addComboOfferToCart as addOfferToCart } from '../../services/comboOfferCart';
import { useNotifications } from '../../context/NotificationContext';
import { useWishlist } from '../../context/useWishlist';
import { useCart } from '../../context/useCart';
import WishlistButton from '../../components/WishlistButton';
import TopReviews from './TopReviews';
import heroImage from '../../assets/apple-silicon-mac-lineup-wwdc-2022-feature-purple.webp';
import productPlaceholder from '../../assets/product-placeholder.svg';
import './Home.css';

function Home() {
    const navigate = useNavigate();
    const { notify } = useNotifications();
    const { isWishlisted, removeFromWishlist } = useWishlist();
    const { reloadCart } = useCart();
    const [products, setProducts] = useState([]);
    const [coupons, setCoupons] = useState([]);
    const [couponTickerCopies, setCouponTickerCopies] = useState(1);
    const [couponTickerDuration, setCouponTickerDuration] = useState(28);
    const [isCouponTickerReady, setIsCouponTickerReady] = useState(false);
    const [comboOffers, setComboOffers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [comboLoading, setComboLoading] = useState(true);
    const [comboError, setComboError] = useState('');
    const [addingOfferId, setAddingOfferId] = useState(null);
    const couponTickerRef = useRef(null);

    const addToCart = async (product) => {
        try {
            const result = await addProductToCart(product.id);
            if (!result.created) {
                notify(
                    result.renewed
                        ? 'Product reservation renewed.'
                        : 'This product is already in your cart.',
                    'info'
                );
                reloadCart();
                navigate('/cart');
                return;
            }

            reloadCart();

            if (isWishlisted(product.id)) {
                try {
                    await removeFromWishlist(product.id, { notifyUser: false });
                } catch (wishlistError) {
                    console.error('Failed to remove carted product from wishlist:', wishlistError);
                    notify('Added to your cart, but we couldn’t remove it from your wishlist.', 'error');
                }
            }

            notify('Added to your cart.');
            setProducts((currentProducts) => currentProducts.filter((item) => item.id !== product.id));
            navigate('/cart');
        } catch (cartError) {
            notify(
                cartError.response?.data?.message ||
                    cartError.response?.data?.detail ||
                    'This product is no longer available.',
                'error'
            );
        }
};

    useEffect(() => {
        const fetchProducts = async () => {
            try {
                const data = await getProducts();
                setProducts(Array.isArray(data) ? data : data.results || []);
            } catch (err) {
                console.error('Failed to load homepage products:', err);
                setError('We couldn’t load products.');
            } finally {
                setLoading(false);
            }
        };

        fetchProducts();
    }, []);

    useEffect(() => {
        let isCurrentRequest = true;

        api.get('coupons/active/')
            .then((response) => {
                if (!isCurrentRequest) return;
                const activeCoupons = Array.isArray(response.data)
                    ? response.data
                    : response.data.results || [];
                setCoupons(activeCoupons);
            })
            .catch((couponError) => {
                console.error('Failed to load homepage coupons:', couponError);
            });

        api.get('combo-offers/')
            .then((response) => {
                if (!isCurrentRequest) return;
                const offers = Array.isArray(response.data)
                    ? response.data
                    : response.data.results || [];
                setComboOffers(offers.filter((offer) => offer.status === 'active'));
            })
            .catch((offerError) => {
                console.error('Failed to load homepage combo offers:', offerError);
                if (isCurrentRequest) setComboError('We couldn’t load combo offers.');
            })
            .finally(() => {
                if (isCurrentRequest) setComboLoading(false);
            });

        return () => {
            isCurrentRequest = false;
        };
    }, []);

    useEffect(() => {
        const track = couponTickerRef.current;
        const firstRun = track?.querySelector('.coupon-ticker-run');
        if (!track || !firstRun) return undefined;

        const observer = new ResizeObserver(() => {
            const runWidth = firstRun.getBoundingClientRect().width;
            const trackWidth = track.clientWidth;
            if (!runWidth || !trackWidth) return;

            const copies = Math.max(1, Math.ceil(trackWidth / runWidth));
            setCouponTickerCopies((currentCopies) => (
                currentCopies === copies ? currentCopies : copies
            ));
            setCouponTickerDuration((runWidth * copies) / 50);
            setIsCouponTickerReady(true);
        });

        observer.observe(track);
        observer.observe(firstRun);
        return () => observer.disconnect();
    }, [coupons]);

    const renderCouponMessages = () => coupons.map((coupon) => {
        const discount = coupon.discount_type === 'percentage'
            ? `${Number(coupon.discount_value)}%`
            : `₹${Number(coupon.discount_value).toLocaleString('en-IN')}`;
        const minimumOrder = Number(coupon.min_order_amount) > 0
            ? ` on orders ₹${Number(coupon.min_order_amount).toLocaleString('en-IN')}+`
            : '';

        return (
            <span className="coupon-ticker-item" key={coupon.id}>
                Use <strong>{coupon.code}</strong> to save {discount}{minimumOrder}
            </span>
        );
    });

    async function addComboOfferToCart(offer) {
        setAddingOfferId(offer.id);
        try {
            const result = await addOfferToCart(offer);
            reloadCart();
            if (result.created) notify('Combo offer added to your cart.');
            else notify(
                result.renewed
                    ? 'Combo offer reservation renewed.'
                    : 'This combo offer is already in your cart.',
                'info'
            );
            navigate('/cart');
        } catch (cartError) {
            console.error('Failed to add combo offer to cart:', cartError);
            notify(
                cartError.response?.data?.message ||
                    cartError.response?.data?.detail ||
                    'We couldn’t add this offer to your cart. Please try again.',
                'error'
            );
        } finally {
            setAddingOfferId(null);
        }
    }

    return (
        <div className="home">
            {coupons.length > 0 && (
                <div className="coupon-ticker" role="region" aria-label="Current coupon offers">
                    <div className="coupon-ticker-track" aria-hidden="true" ref={couponTickerRef}>
                        <div
                            className={`coupon-ticker-content${isCouponTickerReady ? ' is-ready' : ''}`}
                            style={{ '--coupon-ticker-duration': `${couponTickerDuration}s` }}
                        >
                            {[0, 1].map((group) => (
                                <div className="coupon-ticker-group" key={group}>
                                    {Array.from({ length: couponTickerCopies }, (_, copy) => (
                                        <div className="coupon-ticker-run" key={copy}>
                                            {renderCouponMessages()}
                                        </div>
                                    ))}
                                </div>
                            ))}
                        </div>
                    </div>
                    <div className="coupon-ticker-accessible">
                        {coupons.map((coupon) => {
                            const discount = coupon.discount_type === 'percentage'
                                ? `${Number(coupon.discount_value)}%`
                                : `₹${Number(coupon.discount_value).toLocaleString('en-IN')}`;
                            const minimumOrder = Number(coupon.min_order_amount) > 0
                                ? ` on orders ₹${Number(coupon.min_order_amount).toLocaleString('en-IN')} or more`
                                : '';
                            return `Use ${coupon.code} to save ${discount}${minimumOrder}. `;
                        })}
                    </div>
                </div>
            )}
            <section className="hero">
                {/* Left column */}
                <div className="hero-content">
                    <div className="hero-badge">
                        <span className="badge-dot" />
                        Single stock. Swift deals-Grab yours now.
                    </div>

                    <h1>
                        Find your next<br />
                        <span className="hero-highlight">tech</span> device
                    </h1>

                    <p>
                        Shop pre-owned phones, laptops, tablets, and accessories at fair prices.
                    </p>

                    <div className="hero-actions">
                        <Link className="shop-btn" to="/products">Browse Products →</Link>
                        <Link className="learn-btn" to="/learn-more">
                                <span className="play-icon">▷</span> Learn More
                            </Link>
                    </div>
                </div>

                {/* Right column – showcase */}
                <div className="hero-visual" aria-hidden="true">
                    {/* decorative dots */}
                    <div className="hero-dots" />
                    {/* soft purple blob */}
                    <div className="hero-blob" />
                    {/* product image on a podium */}
                    <div className="hero-podium">
                        <img src={heroImage} alt="Tech devices" className="hero-product-img" />
                    </div>
                    {/* floating info badges */}
                    <div className="hero-float-badge badge-trusted">
                        <span className="fbadge-icon"><strong>🛡</strong></span>
                        <span className="fbadge-text">Trusted<br />Marketplace</span>
                    </div>
                    <div className="hero-float-badge badge-value">
                        <span className="fbadge-icon">♻</span>
                        <span className="fbadge-text">Great<br />Value</span>
                    </div>
                </div>
            </section>

            {/* Trust bar */}
            <section className="trust-bar">
                <div className="trust-item">
                    <span className="trust-icon">🚚</span>
                    <div>
                        <strong>Fast &amp; Safe Delivery</strong>
                        <p>Across Kerala</p>
                    </div>
                </div>
                <div className="trust-divider" />
                <div className="trust-item">
                    <span className="trust-icon">🛡</span>
                    <div>
                        <strong>Secure Payments</strong>
                        <p>Shop with Confidence</p>
                    </div>
                </div>
                <div className="trust-divider" />
                <div className="trust-item">
                    <span className="trust-icon">💬</span>
                    <div>
                        <strong>Dedicated Support</strong>
                        <p>We're here to help</p>
                    </div>
                </div>
            </section>

            {(comboLoading || comboError || comboOffers.length > 0) && (
                <section className="combo-offers-section" id="combo-offers">
                    <div className="combo-offers-heading">
                        <div>
                            <span>LIMITED-TIME SAVINGS</span>
                            <h2>Combo offers</h2>
                            <p>Extra value on hand-picked deals.</p>
                        </div>
                    </div>
                    {comboLoading && <p>Loading combo offers…</p>}
                    {comboError && <p className="combo-offers-error" role="alert">{comboError}</p>}
                    {!comboLoading && comboOffers.length > 0 && (
                        <div className="combo-offers-grid">
                            {comboOffers.map((offer) => {
                                const originalPrice = Number(offer.original_price);
                                const offerPrice = Number(offer.offer_price);
                                const discount = originalPrice > 0
                                    ? Math.round((1 - offerPrice / originalPrice) * 100)
                                    : 0;

                                return (
                                    <article className="combo-offer-card" key={offer.id}>
                                        <Link
                                            className="combo-offer-details-link"
                                            to={`/combo-offers/${offer.id}`}
                                            aria-label={`View offer details for ${offer.title || 'combo offer'}`}
                                        />
                                        <div className="combo-offer-image">
                                            <img
                                                src={offer.image || productPlaceholder}
                                                alt={offer.title}
                                            />
                                            {discount > 0 && <span>{discount}% OFF</span>}
                                        </div>
                                        <div className="combo-offer-content">
                                            <h3>{offer.title}</h3>
                                            <p>{offer.description}</p>
                                            <div className="combo-offer-prices">
                                                <strong>₹{offerPrice.toLocaleString('en-IN')}</strong>
                                                <del>₹{originalPrice.toLocaleString('en-IN')}</del>
                                            </div>
                                            <div className="combo-offer-actions">
                                                <Link
                                                    className="combo-offer-view-link"
                                                    to={`/combo-offers/${offer.id}`}
                                                >
                                                    View offer
                                                </Link>
                                                <button
                                                    type="button"
                                                    className="combo-offer-cart-button"
                                                    disabled={addingOfferId === offer.id}
                                                    onClick={() => addComboOfferToCart(offer)}
                                                >
                                                    {addingOfferId === offer.id ? 'Reserving…' : 'Add to cart'}
                                                </button>
                                            </div>
                                        </div>
                                    </article>
                                );
                            })}
                        </div>
                    )}
                </section>
            )}

            <section className="featured-products">
                <h2>Featured products</h2>
                <p>Browse our latest pre-owned devices and accessories.</p>

                {loading && <p>Loading products…</p>}
                {error && <p>{error}</p>}

                {!loading && !error && (
                    <div className="products-grid">
                        {products.slice(0, 4).map((product) => {
                            const productName = product.name || 'Product';
                            const productBrand = product.brand || product.model || 'Brand unavailable';
                            const productPrice = Number(product.price || 0);

                            return (
                                <article className="home-product-card" key={product.id || productName}>
                                    {product.id && (
                                        <Link
                                            className="home-product-details-link"
                                            to={`/products/${product.id}`}
                                            aria-label={`View details for ${productName}`}
                                        />
                                    )}
                                    {product.id && (
                                        <WishlistButton productId={product.id} productName={productName} />
                                    )}
                                    <img
                                        src={
                                            product.images?.find((img) => img.is_primary)?.image ||
                                            product.images?.[0]?.image ||
                                            '/placeholder.png'
                                        }
                                        alt={productName}
                                    />
                                    <div className="home-product-info">
                                        <h3>{productName}</h3>
                                        <p>{productBrand}</p>
                                        <h3>₹{productPrice.toLocaleString('en-IN')}</h3>
                                        {product.id && (
                                            <div className="home-card-actions">
                                                <Link className="view-product-btn" to={`/products/${product.id}`}>View details</Link>
                                                <button className="quick-cart-btn" onClick={() => addToCart(product)}>Add to cart</button>
                                            </div>
                                        )}
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                )}
                {!loading && !error && products.length > 0 && (
                    <div className="featured-products-more">
                        <Link className="show-more-products-btn" to="/products">
                        Shop all products <span aria-hidden="true">→</span>
                        </Link>
                    </div>
                )}
            </section>
            <TopReviews />
        </div>
    );
}

export default Home;
