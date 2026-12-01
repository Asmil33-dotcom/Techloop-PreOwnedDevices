import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getOrder, retryPayment, verifyRazorpayPayment, markPaymentFailed, cancelOrder, returnOrder } from '../../services/orderService';
import './OrderConfirmation.css';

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
    return `₹${Number(price || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(date) {
    if (!date) return 'Not available';
    return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date));
}

function formatDeliveryDate(date) {
    if (!date) return 'Not available';
    return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' })
        .format(new Date(`${date}T00:00:00`));
}

function label(value) {
    return String(value || '').replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function getInvoiceNumber(orderId) {
    return `INV-${orderId}`;
}

async function downloadInvoice(order) {
    const { jsPDF } = await import('jspdf');
    const pdf = new jsPDF();
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 18;
    const contentWidth = pageWidth - margin * 2;
    let y = 20;

    function ensureSpace(height) {
        if (y + height > pageHeight - margin) {
            pdf.addPage();
            y = margin;
        }
    }

    function addText(value, x, maxWidth, fontSize = 10) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(fontSize);
        const lines = pdf.splitTextToSize(String(value), maxWidth);
        pdf.text(lines, x, y);
        y += lines.length * 5;
    }

    function addSectionTitle(title) {
        ensureSpace(12);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(11);
        pdf.text(title, margin, y);
        y += 7;
    }

    const address = order.address_details;
    const addressLines = address
        ? [
            address.full_name,
            address.address_line1,
            address.address_line2,
            address.landmark ? `Near ${address.landmark}` : '',
            [address.city, address.district, address.state, address.pincode]
                .filter(Boolean)
                .join(', '),
            address.phone ? `Phone: ${address.phone}` : ''
        ].filter(Boolean)
        : ['Address details are unavailable.'];

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(20);
    pdf.text('TechLoop', margin, y);
    pdf.setFontSize(14);
    pdf.text('Order invoice', pageWidth - margin, y, { align: 'right' });
    y += 10;

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    addText(`Invoice number: ${getInvoiceNumber(order.id)}`, margin, contentWidth);
    addText(`Order number: #${order.id}`, margin, contentWidth);
    addText(`Placed on: ${formatDate(order.created_at)}`, margin, contentWidth);
    addText(`Order status: ${label(order.status)}`, margin, contentWidth);
    addText(`Payment method: ${label(order.payment_method)}`, margin, contentWidth);
    addText(`Payment status: ${label(order.payment_status)}`, margin, contentWidth);

    y += 4;
    addSectionTitle('Delivery address');
    addressLines.forEach((line) => addText(line, margin, contentWidth));

    y += 4;
    addSectionTitle('Items');
    ensureSpace(10);
    pdf.setFillColor(240, 237, 255);
    pdf.rect(margin, y - 4, contentWidth, 8, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.text('Description', margin + 2, y + 1);
    pdf.text('Amount (INR)', pageWidth - margin - 2, y + 1, { align: 'right' });
    y += 9;

    order.items.forEach((item) => {
        const itemName = item.product_name || item.combo_offer_title || 'Order item';
        const itemType = item.combo_offer ? 'Combo offer' : 'Product';
        const nameLines = pdf.splitTextToSize(itemName, contentWidth - 45);
        const rowHeight = Math.max(15, nameLines.length * 5 + 8);
        ensureSpace(rowHeight);

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(10);
        pdf.text(nameLines, margin + 2, y + 5);
        pdf.setFontSize(8);
        pdf.text(itemType, margin + 2, y + 5 + nameLines.length * 4);
        pdf.setFontSize(10);
        pdf.text(
            Number(item.price || 0).toFixed(2),
            pageWidth - margin - 2,
            y + 5,
            { align: 'right' }
        );
        y += rowHeight;
        pdf.setDrawColor(225, 222, 232);
        pdf.line(margin, y - 2, pageWidth - margin, y - 2);
    });

    const subtotal = order.items.reduce(
        (total, item) => total + Number(item.price || 0),
        0
    );
    const deliveryCharge = Number(order.shipment_charge || 0);
    const total = Number(order.total_amount || 0);
    const totals = [
        ['Items subtotal', subtotal.toFixed(2)],
        ['Shipment / Delivery', deliveryCharge > 0 ? deliveryCharge.toFixed(2) : 'Free'],
        ['Total', total.toFixed(2)]
    ];

    y += 4;
    totals.forEach(([description, amount], index) => {
        ensureSpace(8);
        pdf.setFont('helvetica', index === totals.length - 1 ? 'bold' : 'normal');
        pdf.setFontSize(index === totals.length - 1 ? 11 : 10);
        pdf.text(description, pageWidth - margin - 65, y);
        pdf.text(amount, pageWidth - margin, y, { align: 'right' });
        y += 7;
    });

    pdf.save(`TechLoop-order-${order.id}-invoice.pdf`);
}

function OrderConfirmation() {
    const { id } = useParams();
    const [order, setOrder] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [retrying, setRetrying] = useState(false);
    const [cancelling, setCancelling] = useState(false);
    const [returning, setReturning] = useState(false);
    const [showCancelModal, setShowCancelModal] = useState(false);
    const [showReturnModal, setShowReturnModal] = useState(false);
    const [cancelReason, setCancelReason] = useState('');
    const [returnReason, setReturnReason] = useState('');

    async function handleRetryPayment() {
        setRetrying(true);
        setError('');
        try {
            const data = await retryPayment(id, order.payment_method);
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
                    description: `Order #${id}`,
                    order_id: data.razorpay.order_id,
                    handler: async (response) => {
                        try {
                            await verifyRazorpayPayment(id, {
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
                            markPaymentFailed(id).catch(() => {});
                            setRetrying(false);
                        },
                    },
                };
                const rz = new window.Razorpay(options);
                rz.on('payment.failed', () => {
                    markPaymentFailed(id).catch(() => {});
                });
                rz.open();
            }
        } catch (err) {
            setError('Retry payment failed.');
            setRetrying(false);
        }
    }

    async function handleCancelOrder(e) {
        e.preventDefault();
        if (!cancelReason.trim()) {
            setError('Please provide a reason for cancellation.');
            return;
        }
        setCancelling(true);
        setError('');
        try {
            await cancelOrder(id, { reason: cancelReason });
            window.location.reload();
        } catch (err) {
            setError(err.response?.data?.detail || 'Could not cancel order.');
            setCancelling(false);
        }
    }

    async function handleReturnOrder(e) {
        e.preventDefault();
        if (!returnReason.trim()) {
            setError('Please provide a reason for the return.');
            return;
        }
        setReturning(true);
        setError('');
        try {
            await returnOrder(id, { reason: returnReason });
            window.location.reload();
        } catch (err) {
            setError(err.response?.data?.detail || 'Could not request return.');
            setReturning(false);
        }
    }


    useEffect(() => {
        let isCurrent = true;
        getOrder(id)
            .then((data) => {
                if (isCurrent) setOrder(data);
            })
            .catch(() => {
                if (isCurrent) setError('We couldn’t load your order.');
            })
            .finally(() => {
                if (isCurrent) setLoading(false);
            });
        return () => {
            isCurrent = false;
        };
    }, [id]);

    if (loading) {
        return <div className="order-confirmation"><p>Loading order…</p></div>;
    }

    if (error || !order) {
        return (
            <div className="order-confirmation" role="alert">
                <p>{error || 'Order not found.'}</p>
                <Link to="/products">Continue shopping</Link>
            </div>
        );
    }

    const address = order.address_details;
    const steps = ['pending', 'confirmed', 'shipped', 'out_for_delivery', 'delivered'];
    const completedStep = order.status === 'payment_failed'
        ? -1
        : steps.indexOf(order.status);
    const subtotal = order.items.reduce((total, item) => total + Number(item.price || 0), 0);

    const canCancel = (
        order.status === 'pending' || order.status === 'confirmed'
    ) && order.payment_status !== 'failed';
    const canReturn = order.status === 'delivered' && !order.return_request;

    async function handleDownloadInvoice() {
        try {
            await downloadInvoice(order);
        } catch (downloadError) {
            console.error('Failed to download order invoice:', downloadError);
            setError('Could not download the invoice. Please try again.');
        }
    }

    return <div className="order-confirmation">
        <section className="confirmation-hero">
            <span className="confirmation-icon" aria-hidden="true">✓</span>
            <div><p className="eyebrow">Order placed successfully</p><p>We’ll keep you updated as your order moves from confirmation to delivery.</p></div>
        </section>
        <section className="order-reference">
            <div><span>Invoice number</span><strong>{getInvoiceNumber(order.id)}</strong></div>
            <div><span>Order number</span><strong>#{order.id}</strong></div>
            <div><span>Placed on</span><strong>{formatDate(order.created_at)}</strong></div>
            <div><span>Order total</span><strong>{formatPrice(order.total_amount)}</strong></div>
        </section>
        <section className="confirmation-section">
            <div className="section-title-row"><div><p className="eyebrow">Order status</p><h2>{label(order.status)}</h2></div><span className={`status-badge status-${order.status}`}>{label(order.status)}</span></div>
            {order.status === 'payment_failed' ? (
                <p className="cancelled-note">Payment was unsuccessful. No amount was paid and this order is not being processed.</p>
            ) : (
                <ol className="order-timeline">{['Order placed', 'Confirmed', 'Shipped', 'Out for delivery', 'Delivered'].map((step, index) => <li key={step} className={index <= completedStep ? 'complete' : ''}><span>{index + 1}</span><strong>{step}</strong></li>)}</ol>
            )}
            {order.status === 'cancelled' && <p className="cancelled-note">This order has been cancelled.</p>}
            {order.status === 'return_requested' && (
                <div className="return-status-info return-status-pending">
                    <strong>Return Pending:</strong> Your return request has been submitted and is awaiting admin approval.
                </div>
            )}
            {order.status === 'returned' && (
                <div className="return-status-info return-status-returned">
                    <strong>Order Returned:</strong> This order has been accepted as returned.
                </div>
            )}
            {order.cancellation && (
                <div className="cancellation-info">
                    <strong>Cancellation reason:</strong> {order.cancellation.reason}
                </div>
            )}
            {order.return_request && (
                <div className="cancellation-info return-request-info">
                    <strong>Return Request ({order.return_request.status}):</strong> {order.return_request.reason}
                    {order.return_request.admin_comment && (
                        <div className="return-request-admin-note">
                            <em>Admin note:</em> {order.return_request.admin_comment}
                        </div>
                    )}
                </div>
            )}
        </section>
        {(order.carrier_name || order.tracking_number || order.tracking_url || order.estimated_delivery_date) && (
            <section className="confirmation-section shipment-tracking">
                <p className="eyebrow">Shipment tracking</p>
                <div className="shipment-tracking-details">
                    {order.carrier_name && (
                        <div><span>Carrier</span><strong>{order.carrier_name}</strong></div>
                    )}
                    {order.tracking_number && (
                        <div><span>Tracking number</span><strong>{order.tracking_number}</strong></div>
                    )}
                    {order.estimated_delivery_date && (
                        <div>
                            <span>Estimated delivery</span>
                            <strong>{formatDeliveryDate(order.estimated_delivery_date)}</strong>
                        </div>
                    )}
                </div>
                {order.tracking_url && (
                    <a
                        className="shipment-tracking-link"
                        href={order.tracking_url}
                        target="_blank"
                        rel="noreferrer"
                    >
                        Track shipment
                    </a>
                )}
            </section>
        )}
        <div className="confirmation-grid">
            <section className="confirmation-section"><p className="eyebrow">Delivery address</p>{address ? <address className="delivery-address"><strong>{address.full_name}</strong><span>{address.address_line1}</span>{address.address_line2 && <span>{address.address_line2}</span>}{address.landmark && <span>Near {address.landmark}</span>}<span>{address.city}, {address.district}, {address.state} {address.pincode}</span><span>Phone: {address.phone}</span></address> : <p>Your delivery address is linked to this order.</p>}</section>
            <section className="confirmation-section"><p className="eyebrow">Payment details</p><div className="detail-list"><div><span>Method</span><strong>{label(order.payment_method)}</strong></div><div><span>Payment status</span><strong>{label(order.payment_status)}</strong></div>{order.razorpay_order_id && <div><span>Payment reference</span><strong>{order.razorpay_order_id}</strong></div>}</div></section>
        </div>
        <section className="confirmation-section"><div className="section-title-row"><div><p className="eyebrow">Your items</p><h2>Order summary</h2></div><span>{order.items.length} {order.items.length === 1 ? 'item' : 'items'}</span></div><ul className="order-items">{order.items.map((item) => <li key={item.id}>{item.product_image && <img src={item.product_image} alt={item.product_name || 'Product'} className="order-item-thumb" />}<span className="item-mark" aria-hidden="true">{item.combo_offer ? 'Bundle' : 'Item'}</span>
            <div><strong>{item.product_name || item.combo_offer_title || 'Order item'}</strong><span>{item.combo_offer ? 'Combo offer' : 'Product'}</span></div><strong>{formatPrice(item.price)}</strong></li>)}</ul>
            <div className="order-total"><span>Items subtotal</span><span>{formatPrice(subtotal)}</span><span>Shipment / Delivery</span><span>{Number(order.shipment_charge || 0) > 0 ? formatPrice(order.shipment_charge) : 'Free'}</span><strong>Total paid</strong><strong>{formatPrice(order.total_amount)}</strong></div></section>

        {error && <p className="form-error" role="alert">{error}</p>}

        <div className="order-actions">
            {order.payment_status === 'failed' && order.retry_available && (
                <button type="button" className="primary-button" onClick={handleRetryPayment} disabled={retrying}>
                    {retrying ? 'Retrying...' : 'Retry Payment'}
                </button>
            )}
            {order.payment_status === 'failed' && !order.retry_available && (
                <p className="cancelled-note">Retry payment is unavailable because one or more items are no longer in your cart or available.</p>
            )}
            {canCancel && (
                <button type="button" className="print-button cancel-order-button" onClick={() => setShowCancelModal(true)}>
                    Cancel Order
                </button>
            )}

            {showCancelModal && (
                <div className="order-modal-backdrop">
                    <div className="order-action-modal">
                        <h3>Cancel Order</h3>
                        <p>Please enter the reason for cancelling this order:</p>
                        <form onSubmit={handleCancelOrder}>
                            <textarea
                                required
                                rows="4"
                                value={cancelReason}
                                onChange={(e) => setCancelReason(e.target.value)}
                                placeholder="Type your reason here..."
                                className="order-modal-textarea"
                            ></textarea>
                            <div className="order-modal-actions">
                                <button type="button" onClick={() => setShowCancelModal(false)} className="order-modal-cancel-btn">Close</button>
                                <button type="submit" disabled={cancelling} className="order-modal-confirm-cancel-btn">{cancelling ? 'Cancelling...' : 'Confirm Cancellation'}</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
            {canReturn && (
                <button type="button" className="print-button return-order-button" onClick={() => setShowReturnModal(true)}>
                    Return Order
                </button>
            )}
            {order.return_request && (
                <div className="return-status-info">
                    <strong>Return request:</strong> {order.return_request.status.charAt(0).toUpperCase() + order.return_request.status.slice(1)}
                    {order.return_request.reason && <span> — {order.return_request.reason}</span>}
                </div>
            )}

            {showReturnModal && (
                <div className="order-modal-backdrop">
                    <div className="order-action-modal">
                        <h3>Return Order</h3>
                        <p>Please enter the reason for returning this order:</p>
                        <form onSubmit={handleReturnOrder}>
                            <textarea
                                required
                                rows="4"
                                value={returnReason}
                                onChange={(e) => setReturnReason(e.target.value)}
                                placeholder="Type your reason here..."
                                className="order-modal-textarea"
                            ></textarea>
                            <div className="order-modal-actions">
                                <button type="button" onClick={() => setShowReturnModal(false)} className="order-modal-cancel-btn">Close</button>
                                <button type="submit" disabled={returning} className="order-modal-confirm-return-btn">{returning ? 'Processing...' : 'Confirm Return'}</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
            <Link to="/products" className="primary-button">Continue shopping</Link>
            <button type="button" className="print-button" onClick={() => window.print()}>Print receipt</button>
            <button type="button" className="print-button" onClick={handleDownloadInvoice}>
                Download invoice (PDF)
            </button>
            <Link to="/orders" className="secondary-link">My orders</Link>
            <Link to="/profile" className="secondary-link">Manage account</Link>
        </div>
    </div>;
}

export default OrderConfirmation;
