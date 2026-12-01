
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import { useNotifications } from '../../context/NotificationContext';
import { useCart } from '../../context/useCart';
import api from '../../services/api';
import { getCart } from '../../services/cartService';
import { createOrder, verifyRazorpayPayment, markPaymentFailed } from '../../services/orderService';
import { getWallet, payWalletOrder } from '../../services/walletService';
import './Checkout.css';

const emptyAddress = {
    full_name: '',
    phone: '',
    address_line1: '',
    address_line2: '',
    landmark: '',
    city: '',
    district: '',
    state: '',
    pincode: '',
    address_type: 'home',
    is_default: false,
};

const PAYMENT_OPTIONS = [
    { value: 'cod', label: 'Cash on Delivery', description: 'Pay in cash when your order arrives.' },
    { value: 'wallet', label: 'TechLoop Wallet', description: 'Pay securely using your available wallet balance.' },
    { value: 'razorpay', label: 'Razorpay', description: 'Pay securely with cards, UPI, netbanking and wallets.' },
];

function getMessage(error, fallback) {
    const data = error.response?.data;
    return data?.message
        || (data && typeof data === 'object'
            ? Object.values(data).flat().join(' ')
            : fallback)
        || fallback;
}

function asList(data) {
    return Array.isArray(data) ? data : data?.results || [];
}

function loadRazorpayScript() {
    return new Promise((resolve) => {
        if (window.Razorpay) {
            resolve(true);
            return;
        }
        const script = document.createElement('script');
        script.src = 'https://checkout.razorpay.com/v1/checkout.js';
        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);
        document.body.appendChild(script);
    });
}

function formatPrice(price) {
    return `₹${Number(price || 0).toLocaleString('en-IN')}`;
}

function Checkout() {
    const { isAuthenticated } = useAuth();
    const { notify } = useNotifications();
    const {
        reloadCart,
        setCartItems: setContextCartItems,
        setCartCount
    } = useCart();
    const navigate = useNavigate();

    const [cartItems, setCartItems] = useState([]);
    const [addresses, setAddresses] = useState([]);
    const [selectedAddressId, setSelectedAddressId] = useState(null);
    const [editingAddressId, setEditingAddressId] = useState(null);
    const [paymentMethod, setPaymentMethod] = useState('cod');
    const [couponCode, setCouponCode] = useState('');
    const [couponDiscount, setCouponDiscount] = useState(0);

    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [savingAddress, setSavingAddress] = useState(false);
    const [addressError, setAddressError] = useState('');
    const [showAddressForm, setShowAddressForm] = useState(false);
    const [address, setAddress] = useState(emptyAddress);

    const [placing, setPlacing] = useState(false);
    const [checkoutError, setCheckoutError] = useState('');
    const [walletBalance, setWalletBalance] = useState(null);

    useEffect(() => {
        if (!isAuthenticated) return undefined;
        let isCurrent = true;

        Promise.all([
            getCart(),
            api.get('addresses/'),
            getWallet().catch(() => null),
        ])
            .then(([cartData, addressResponse, walletData]) => {
                if (!isCurrent) return;
                setCartItems(Array.isArray(cartData.items) ? cartData.items : []);
                if (walletData) setWalletBalance(Number(walletData.available_balance || 0));
                const list = asList(addressResponse.data);
                setAddresses(list);
                const defaultAddress = list.find((item) => item.is_default) || list[0];
                if (defaultAddress) setSelectedAddressId(defaultAddress.id);
            })
            .catch((error) => {
                if (isCurrent) {
                    setLoadError(getMessage(error, 'We couldn’t load your checkout details.'));
                }
            })
            .finally(() => {
                if (isCurrent) setLoading(false);
            });

        return () => {
            isCurrent = false;
        };
    }, [isAuthenticated]);

    // Check every second and automatically remove expired reservations from checkout
    useEffect(() => {
        if (!isAuthenticated || cartItems.length === 0) return undefined;

        const interval = window.setInterval(() => {
            const now = Date.now();
            setCartItems((prevItems) => {
                if (!prevItems || prevItems.length === 0) return prevItems;

                const expired = [];
                const remaining = [];

                for (const item of prevItems) {
                    const target = item.product || item.combo_offer;
                    const reservedUntil = target?.reserved_until;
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
                        const name = item.product?.name || item.combo_offer?.title || 'An item';
                        notify(
                            `Reservation for "${name}" has expired and was automatically removed from your order.`,
                            'info'
                        );
                    });
                    reloadCart();
                    return remaining;
                }

                return prevItems;
            });
        }, 1000);

        return () => window.clearInterval(interval);
    }, [isAuthenticated, cartItems.length, notify, reloadCart]);

    function startAddingAddress() {
        setAddress(emptyAddress);
        setEditingAddressId(null);
        setAddressError('');
        setShowAddressForm(true);
    }

    function startEditingAddress(savedAddress) {
        setAddress({
            ...emptyAddress,
            full_name: savedAddress.full_name || '',
            phone: savedAddress.phone || '',
            address_line1: savedAddress.address_line1 || '',
            address_line2: savedAddress.address_line2 || '',
            landmark: savedAddress.landmark || '',
            city: savedAddress.city || '',
            district: savedAddress.district || '',
            state: savedAddress.state || '',
            pincode: savedAddress.pincode || '',
            address_type: savedAddress.address_type || 'home',
            is_default: Boolean(savedAddress.is_default)
        });
        setEditingAddressId(savedAddress.id);
        setAddressError('');
        setShowAddressForm(true);
    }

    function cancelAddressForm() {
        setAddress(emptyAddress);
        setEditingAddressId(null);
        setAddressError('');
        setShowAddressForm(false);
    }

    async function handleAddressSave(event) {
        event.preventDefault();
        setSavingAddress(true);
        setAddressError('');
        try {
            const isEditing = editingAddressId !== null;
            const saveResponse = isEditing
                ? await api.patch(`addresses/${editingAddressId}/`, address)
                : await api.post('addresses/', address);
            const response = await api.get('addresses/');
            const list = asList(response.data);
            setAddresses(list);
            const savedAddressId = saveResponse.data?.id || editingAddressId;
            const savedAddress = savedAddressId
                ? list.find((item) => item.id === savedAddressId)
                : list.find((item) => (
                    item.full_name === address.full_name &&
                    item.phone === address.phone &&
                    item.address_line1 === address.address_line1
                ));
            if (savedAddress) setSelectedAddressId(savedAddress.id);
            setAddress(emptyAddress);
            setEditingAddressId(null);
            setShowAddressForm(false);
            notify(isEditing ? 'Address updated.' : 'Address saved.');
        } catch (saveError) {
            setAddressError(getMessage(saveError, 'We couldn’t save the address.'));
        } finally {
            setSavingAddress(false);
        }
    }

    function updateAddressField(name, value) {
        setAddress((current) => ({ ...current, [name]: value }));
    }

    function clearCartAfterOrder() {
        setContextCartItems([]);
        setCartCount(0);
    }

    const subtotal = cartItems.reduce((total, item) => {
        const price = item.product
            ? item.product.price
            : item.combo_offer?.offer_price;
        return total + Number(price || 0);
    }, 0);

    const shippingFee = cartItems.reduce((total, item) => {
        return total + (item.product ? Number(item.product.shipment_charge || 0) : 0);
    }, 0);

    const finalTotal = Math.max(0, subtotal + shippingFee - couponDiscount);

    async function handleApplyCoupon() {
        try {
            const response = await api.get('coupons/');
            const list = asList(response.data);
            const found = list.find(c => c.code.toLowerCase() === couponCode.trim().toLowerCase() && c.active);
            if (found) {
                if (subtotal < Number(found.min_order_amount)) {
                    notify(`Minimum order amount for this coupon is ${formatPrice(found.min_order_amount)}`);
                    return;
                }
                let discount = 0;
                if (found.discount_type === 'percentage') {
                    discount = (subtotal * Number(found.discount_value)) / 100;
                } else {
                    discount = Number(found.discount_value);
                }
                setCouponDiscount(discount);
                notify('Coupon applied successfully.');
            } else {
                notify('Invalid or expired coupon code.');
            }
        } catch {
            notify('Could not apply coupon.');
        }
    }

    async function handlePlaceOrder() {
        if (!selectedAddressId) {
            setCheckoutError('Please select a delivery address.');
            return;
        }
        if (cartItems.length === 0) {
            setCheckoutError('Your cart is empty.');
            return;
        }

        setPlacing(true);
        setCheckoutError('');
        try {
            const order = await createOrder({
                address_id: selectedAddressId,
                payment_method: paymentMethod,
            });

            if (paymentMethod === 'wallet') {
                await payWalletOrder(order.id);
                clearCartAfterOrder();
                notify('Payment successful. Order placed.');
                navigate(`/order-success/${order.id}`);
            } else if (paymentMethod === 'razorpay') {
                const loaded = await loadRazorpayScript();
                if (!loaded) {
                    setCheckoutError('Could not load Razorpay checkout. Please try again.');
                    return;
                }

                const options = {
                    key: order.razorpay.key_id,
                    amount: order.razorpay.amount,
                    currency: order.razorpay.currency,
                    name: 'TechLoop',
                    description: `Order #${order.id}`,
                    order_id: order.razorpay.order_id,
                    handler: async (response) => {
                        try {
                            await verifyRazorpayPayment(order.id, {
                                razorpay_payment_id: response.razorpay_payment_id,
                                razorpay_order_id: response.razorpay_order_id,
                                razorpay_signature: response.razorpay_signature,
                            });
                            clearCartAfterOrder();
                            notify('Payment successful. Order placed.');
                            navigate(`/order-success/${order.id}`);
                        } catch (verifyError) {
                            setCheckoutError(getMessage(verifyError, 'Payment verification failed.'));
                        }
                    },
                    prefill: {
                        name: addresses.find((item) => item.id === selectedAddressId)?.full_name,
                    },
                    theme: { color: '#5b3fd3' },
                    modal: {
                        ondismiss: () => {
                            setPlacing(false);
                            markPaymentFailed(order.id).catch(() => {});
                            navigate(`/payment-status/${order.id}`);
                        },
                    },
                };
                const razorpay = new window.Razorpay(options);
                razorpay.on('payment.failed', () => {
                    setPlacing(false);
                    markPaymentFailed(order.id).catch(() => {});
                    navigate(`/payment-status/${order.id}`);
                });
                razorpay.open();
            } else {
                clearCartAfterOrder();
                notify('Order placed successfully.');
                navigate(`/order-success/${order.id}`);
            }
        } catch (error) {
            setCheckoutError(getMessage(error, 'We couldn’t place your order. Please try again.'));
        } finally {
            setPlacing(false);
        }
    }

    if (!isAuthenticated) {
        return (
            <div className="checkout-page">
                <h1>Checkout</h1>
                <p>Please sign in to continue.</p>
                <Link to="/login">Sign in</Link>
            </div>
        );
    }

    if (loading) {
        return <div className="checkout-page"><p>Loading checkout…</p></div>;
    }

    if (loadError) {
        return (
            <div className="checkout-page" role="alert">
                <p>{loadError}</p>
            </div>
        );
    }

    if (cartItems.length === 0) {
        return (
            <div className="checkout-page">
                <h1>Checkout</h1>
                <p>Your cart is empty.</p>
                <Link to="/products">Continue shopping</Link>
            </div>
        );
    }

    return (
        <div className="checkout-page">
            <h1>Checkout</h1>
            <p>Review your order, choose a delivery address and payment method.</p>

            <div className="checkout-layout">
                <div className="checkout-main">
                    <section className="checkout-section">
                        <div className="section-header">
                            <h2>Delivery address</h2>
                            <button
                                type="button"
                                className="link-button"
                                onClick={() => (
                                    showAddressForm
                                        ? cancelAddressForm()
                                        : startAddingAddress()
                                )}
                            >
                                {showAddressForm ? 'Cancel' : 'Add new address'}
                            </button>
                        </div>

                        {addresses.length === 0 && !showAddressForm && (
                            <p className="empty-state">No saved addresses yet. Add one to continue.</p>
                        )}

                        <div className="address-list">
                            {addresses.map((item) => (
                                <div
                                    className={`address-option ${selectedAddressId === item.id ? 'selected' : ''}`}
                                    key={item.id}
                                >
                                    <label className="address-option-select">
                                        <input
                                            type="radio"
                                            name="address"
                                            checked={selectedAddressId === item.id}
                                            onChange={() => setSelectedAddressId(item.id)}
                                        />
                                        <div>
                                            <strong>{item.full_name}</strong>
                                            {item.is_default && <span className="default-tag">Default</span>}
                                            <p>
                                                {item.address_line1}
                                                {item.address_line2 && `, ${item.address_line2}`}
                                                {item.landmark && `, Near ${item.landmark}`}
                                                <br />
                                                {item.city}, {item.district}, {item.state} {item.pincode}
                                                <br />
                                                {item.phone}
                                            </p>
                                        </div>
                                    </label>
                                    <button
                                        type="button"
                                        className="address-edit-button"
                                        onClick={() => startEditingAddress(item)}
                                    >
                                        Edit
                                    </button>
                                </div>
                            ))}
                        </div>

                        {showAddressForm && (
                            <form className="address-form" onSubmit={handleAddressSave}>
                                <div className="form-grid">
                                    <label>
                                        Full name
                                        <input
                                            required
                                            value={address.full_name}
                                            onChange={(event) => updateAddressField('full_name', event.target.value)}
                                        />
                                    </label>
                                    <label>
                                        Phone number
                                        <input
                                            required
                                            value={address.phone}
                                            onChange={(event) => updateAddressField('phone', event.target.value.replace(/\D/g, ''))}
                                        />
                                    </label>
                                    <label className="form-full">
                                        Address line 1
                                        <input
                                            required
                                            value={address.address_line1}
                                            onChange={(event) => updateAddressField('address_line1', event.target.value)}
                                        />
                                    </label>
                                    <label className="form-full">
                                        Address line 2 <em>Optional</em>
                                        <input
                                            value={address.address_line2 || ''}
                                            onChange={(event) => updateAddressField('address_line2', event.target.value)}
                                        />
                                    </label>
                                    <label className="form-full">
                                        Landmark <em>Optional</em>
                                        <input
                                            value={address.landmark || ''}
                                            onChange={(event) => updateAddressField('landmark', event.target.value)}
                                        />
                                    </label>
                                    <label>
                                        City
                                        <input
                                            required
                                            value={address.city}
                                            onChange={(event) => updateAddressField('city', event.target.value)}
                                        />
                                    </label>
                                    <label>
                                        District
                                        <input
                                            required
                                            value={address.district}
                                            onChange={(event) => updateAddressField('district', event.target.value)}
                                        />
                                    </label>
                                    <label>
                                        State
                                        <input
                                            required
                                            value={address.state}
                                            onChange={(event) => updateAddressField('state', event.target.value)}
                                        />
                                    </label>
                                    <label>
                                        Pincode
                                        <input
                                            required
                                            maxLength="6"
                                            value={address.pincode}
                                            onChange={(event) => updateAddressField('pincode', event.target.value)}
                                        />
                                    </label>
                                    <label>
                                        Address type
                                        <select
                                            value={address.address_type}
                                            onChange={(event) => updateAddressField('address_type', event.target.value)}
                                        >
                                            <option value="home">Home</option>
                                            <option value="work">Work</option>
                                            <option value="other">Other</option>
                                        </select>
                                    </label>
                                </div>
                                {addressError && <p className="form-error" role="alert">{addressError}</p>}
                                <div className="form-actions">
                                    <button className="primary-button" type="submit" disabled={savingAddress}>
                                        {savingAddress
                                            ? 'Saving…'
                                            : editingAddressId
                                                ? 'Update address'
                                                : 'Save address'}
                                    </button>
                                </div>
                            </form>
                        )}
                    </section>

                    <section className="checkout-section">
                        <h2>Payment method</h2>
                        <div className="payment-options">
                            {PAYMENT_OPTIONS.map((option) => (
                                <label
                                    className={`payment-option ${paymentMethod === option.value ? 'selected' : ''}`}
                                    key={option.value}
                                >
                                    <input
                                        type="radio"
                                        name="payment"
                                        value={option.value}
                                        checked={paymentMethod === option.value}
                                        onChange={() => setPaymentMethod(option.value)}
                                    />
                                    <div>
                                        <strong>{option.label}</strong>
                                        <p>{option.description}</p>
                                        {option.value === 'wallet' && walletBalance !== null && (
                                            <p>
                                                Available: {formatPrice(walletBalance)}
                                                {walletBalance < finalTotal
                                                    ? ` · Short by ${formatPrice(finalTotal - walletBalance)}`
                                                    : ' · Enough balance available'}
                                            </p>
                                        )}
                                    </div>
                                </label>
                            ))}
                        </div>
                    </section>
                </div>

                <aside className="checkout-summary">
                    <h2>Order summary</h2>
                    <ul className="summary-items">
                        {cartItems.map((item) => {
                            const price = item.product
                                ? item.product.price
                                : item.combo_offer?.offer_price;
                            const name = item.product
                                ? item.product.name
                                : item.combo_offer?.title;
                            const image = item.product
                                ? (item.product.images?.find((img) => img.is_primary)?.image ||
                                    item.product.images?.[0]?.image)
                                : item.combo_offer?.image;
                            return (
                                <li key={item.id} className="summary-item">
                                    <img src={image || '/placeholder.png'} alt={name} />
                                    <div>
                                        <p>{name}</p>
                                        <span>{formatPrice(price)}</span>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                    <div className="summary-row">
                        <span>Items</span>
                        <span>{cartItems.length}</span>
                    </div>
                    <div className="summary-row">
                        <span>Subtotal</span>
                        <span>{formatPrice(subtotal)}</span>
                    </div>
                    <div className="summary-row">
                        <span>Shipment Charge</span>
                        <span>{shippingFee > 0 ? formatPrice(shippingFee) : 'Free'}</span>
                    </div>
                    {couponDiscount > 0 && (
                        <div className="summary-row">
                            <span>Coupon Discount</span>
                            <span>-{formatPrice(couponDiscount)}</span>
                        </div>
                    )}
                    <div className="summary-row total">
                        <span>Total</span>
                        <span>{formatPrice(finalTotal)}</span>
                    </div>

                    <div style={{ margin: '15px 0', display: 'flex', gap: '10px' }}>
                        <input
                            type="text"
                            placeholder="Enter coupon code"
                            value={couponCode}
                            onChange={(e) => setCouponCode(e.target.value)}
                            style={{ padding: '8px', flex: 1, borderRadius: '4px', border: '1px solid #ccc' }}
                        />
                        <button type="button" onClick={handleApplyCoupon} style={{ padding: '8px 12px', background: '#5b3fd3', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>Apply</button>
                    </div>

                    {checkoutError && <p className="form-error" role="alert">{checkoutError}</p>}

                    <button
                        className="primary-button place-order-button"
                        type="button"
                        disabled={placing || !selectedAddressId}
                        onClick={handlePlaceOrder}
                    >
                        {placing ? 'Placing order…' : 'Place order'}
                    </button>
                    <Link to="/cart" className="back-link">Back to cart</Link>
                </aside>
            </div>
        </div>
    );
}

export default Checkout;