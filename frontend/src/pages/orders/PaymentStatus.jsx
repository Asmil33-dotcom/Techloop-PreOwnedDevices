import { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { getOrder, retryPayment, verifyRazorpayPayment, markPaymentFailed } from '../../services/orderService';
import './PaymentStatus.css';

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

function PaymentStatus() {
    const { orderId } = useParams();
    const [order, setOrder] = useState(null);
    const [loading, setLoading] = useState(true);
    const [retrying, setRetrying] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        getOrder(orderId)
            .then(data => {
                setOrder(data);
                setLoading(false);
            })
            .catch(() => setLoading(false));
    }, [orderId]);

    async function handleRetryPayment() {
        setRetrying(true);
        setError('');
        try {
            const data = await retryPayment(orderId, order.payment_method);
            if (order.payment_method === 'razorpay' && data.razorpay) {
                const loaded = await loadRazorpayScript();
                if (!loaded) {
                    setError('Could not load Razorpay.');
                    setRetrying(false);
                    return;
                }

                const options = {
                    key: data.razorpay.key_id,
                    amount: data.razorpay.amount,
                    currency: data.razorpay.currency,
                    name: 'TechLoop',
                    description: `Order #${orderId}`,
                    order_id: data.razorpay.order_id,
                    handler: async (response) => {
                        try {
                            await verifyRazorpayPayment(orderId, {
                                razorpay_payment_id: response.razorpay_payment_id,
                                razorpay_order_id: response.razorpay_order_id,
                                razorpay_signature: response.razorpay_signature,
                            });
                            window.location.reload();
                        } catch (err) {
                            setError('Payment verification failed.');
                            setRetrying(false);
                        }
                    },
                    modal: {
                        ondismiss: () => {
                            markPaymentFailed(orderId).catch(() => {});
                            setRetrying(false);
                        },
                    },
                };
                const rz = new window.Razorpay(options);
                rz.on('payment.failed', () => {
                    markPaymentFailed(orderId).catch(() => {});
                });
                rz.open();
            }
        } catch (err) {
            setError('Retry payment failed.');
            setRetrying(false);
        }
    }

    if (loading) return <div className="payment-status">Loading...</div>;
    if (!order) return <div className="payment-status">Order not found.</div>;

    const isSuccess = order.payment_status === 'paid';

    return (
        <div className="payment-status">
            {isSuccess ? (
                <>
                    <h1>Payment Successful!</h1>
                    <p>Thank you for your purchase.</p>
                    <Link to={`/orders/${order.id}`}>View Order</Link>
                </>
            ) : (
                <>
                    <h1>Payment Failed</h1>
                    <p>Your payment was not successful. Please try again.</p>
                    {error && <p className="error-message">{error}</p>}
                    <div className="payment-actions">
                        {order.retry_available ? (
                            <button onClick={handleRetryPayment} disabled={retrying}>
                                {retrying ? 'Retrying...' : 'Retry Payment'}
                            </button>
                        ) : (
                            <p>Your items are no longer available for retry. Add them to your cart again if they are still available.</p>
                        )}
                        <Link to="/cart">Cart</Link>
                        <Link to="/orders">My Orders</Link>
                    </div>
                </>
            )}
        </div>
    );
}

export default PaymentStatus;
