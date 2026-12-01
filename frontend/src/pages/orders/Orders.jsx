import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Pagination from '../../components/Pagination';
import { getOrders } from '../../services/orderService';
import './Orders.css';

function formatPrice(price) {
    return `₹${Number(price || 0).toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    })}`;
}

function formatDate(value) {
    if (!value) return 'Not available';

    return new Intl.DateTimeFormat('en-IN', {
        dateStyle: 'medium'
    }).format(new Date(value));
}

function formatLabel(value) {
    return String(value || '')
        .replace(/_/g, ' ')
        .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function Orders() {
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [paymentFilter, setPaymentFilter] = useState('all');
    const [query, setQuery] = useState('');
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(12);

    useEffect(() => {
        let isCurrent = true;

        getOrders()
            .then((data) => {
                if (isCurrent) setOrders(data);
            })
            .catch((loadError) => {
                if (!isCurrent) return;

                console.error('Failed to load orders:', loadError);
                setError('We couldn’t load your orders. Please try again.');
            })
            .finally(() => {
                if (isCurrent) setLoading(false);
            });

        return () => {
            isCurrent = false;
        };
    }, []);

    if (loading) {
        return (
            <main className="orders-page">
                <p>Loading your orders…</p>
            </main>
        );
    }

    if (error) {
        return (
            <main className="orders-page">
                <p className="orders-error" role="alert">{error}</p>
                <Link to="/profile">Back to account</Link>
            </main>
        );
    }

    const normalizedQuery = query.trim().toLowerCase();
    const filteredOrders = orders.filter((order) => {
        const itemNames = order.items
            .map((item) => item.product_name || item.combo_offer_title)
            .join(' ')
            .toLowerCase();
        const matchesQuery = !normalizedQuery
            || String(order.id).includes(normalizedQuery)
            || itemNames.includes(normalizedQuery);
        const matchesStatus = statusFilter === 'all' || order.status === statusFilter;
        const matchesPayment = paymentFilter === 'all'
            || order.payment_method === paymentFilter;

        return matchesQuery && matchesStatus && matchesPayment;
    });
    const paginatedOrders = filteredOrders.slice(
        (page - 1) * pageSize,
        page * pageSize
    );

    function clearFilters() {
        setStatusFilter('all');
        setPaymentFilter('all');
        setQuery('');
        setPage(1);
    }

    return (
        <main className="orders-page">
            <header className="orders-heading">
                <p className="orders-kicker">MY ACCOUNT</p>
                <h1>My orders</h1>
                <p>Track your purchases and view each order’s full details.</p>
            </header>

            {orders.length === 0 ? (
                <section className="orders-empty">
                    <h2>No orders yet</h2>
                    <p>Once you place an order, it will appear here.</p>
                    <Link to="/products">Start shopping</Link>
                </section>
            ) : (
                <>
                    <section className="orders-filters" aria-label="Filter orders">
                        <label>
                            Search orders or items
                            <input
                                value={query}
                                onChange={(event) => setQuery(event.target.value)}
                                placeholder="Order number or item"
                            />
                        </label>

                        <label>
                            Status
                            <select
                                value={statusFilter}
                                onChange={(event) => setStatusFilter(event.target.value)}
                            >
                                <option value="all">All statuses</option>
                                <option value="pending">Pending</option>
                                <option value="payment_failed">Payment Failed</option>
                                <option value="confirmed">Confirmed</option>
                                <option value="shipped">Shipped</option>
                                <option value="out_for_delivery">Out for Delivery</option>
                                <option value="delivered">Delivered</option>
                                <option value="return_requested">Return Requested</option>
                                <option value="returned">Returned</option>
                                <option value="cancelled">Cancelled</option>
                            </select>
                        </label>

                        <label>
                            Payment
                            <select
                                value={paymentFilter}
                                onChange={(event) => setPaymentFilter(event.target.value)}
                            >
                                <option value="all">All payment methods</option>
                                <option value="cod">Cash on Delivery</option>
                                <option value="upi">UPI</option>
                                <option value="wallet">Wallet</option>
                                <option value="razorpay">Razorpay</option>
                            </select>
                        </label>

                        <button type="button" onClick={clearFilters}>
                            Clear filters
                        </button>
                    </section>

                    <p className="orders-result-count">
                        {filteredOrders.length}{' '}
                        {filteredOrders.length === 1 ? 'order' : 'orders'} found
                    </p>

                    {filteredOrders.length === 0 ? (
                        <section className="orders-empty filtered-empty">
                            <h2>No matching orders</h2>
                            <p>Try changing or clearing the filters.</p>
                            <button type="button" onClick={clearFilters}>
                                Clear filters
                            </button>
                        </section>
                    ) : (
                        <>
                            <div className="orders-list">
                                {paginatedOrders.map((order) => {
                                    const firstItemWithImage = order.items.find(
                                        (item) => item.product_image
                                    );
                                    const imageUrl = firstItemWithImage
                                        ? firstItemWithImage.product_image
                                        : '/placeholder.png';
                                    const itemNames = order.items
                                        .map((item) => (
                                            item.product_name || item.combo_offer_title
                                        ))
                                        .filter(Boolean);

                                    return (
                                        <article className="order-list-card" key={order.id}>
                                            <img
                                                src={imageUrl}
                                                alt={itemNames[0] || 'Order Item'}
                                                className="order-item-image"
                                            />

                                            <div className="order-list-main">
                                                <div className="order-list-heading">
                                                    <div>
                                                        <span className="order-number">
                                                            Order #{order.id}
                                                        </span>
                                                        <h2>
                                                            {itemNames.slice(0, 2).join(', ')
                                                                || 'Your order'}
                                                            {itemNames.length > 2
                                                                ? ` +${itemNames.length - 2} more`
                                                                : ''}
                                                        </h2>
                                                    </div>
                                                    <span
                                                        className={`order-list-status status-${order.status}`}
                                                    >
                                                        {formatLabel(order.status)}
                                                    </span>
                                                </div>

                                                <div className="order-list-meta">
                                                    <span>Placed {formatDate(order.created_at)}</span>
                                                    <span>
                                                        {order.items.length}{' '}
                                                        {order.items.length === 1 ? 'item' : 'items'}
                                                    </span>
                                                    <span>{formatLabel(order.payment_method)}</span>
                                                    <span
                                                        className={`payment-status-${order.payment_status}`}
                                                    >
                                                        {formatLabel(order.payment_status)}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="order-list-total">
                                                <span>Total</span>
                                                <strong>{formatPrice(order.total_amount)}</strong>
                                                <Link to={`/orders/${order.id}`}>
                                                    View details
                                                </Link>
                                            </div>
                                        </article>
                                    );
                                })}
                            </div>

                            <Pagination
                                page={page}
                                pageSize={pageSize}
                                count={filteredOrders.length}
                                onPageChange={(newPage) => setPage(newPage)}
                                onPageSizeChange={(newPageSize) => {
                                    setPageSize(newPageSize);
                                    setPage(1);
                                }}
                            />
                        </>
                    )}
                </>
            )}
        </main>
    );
}

export default Orders;
