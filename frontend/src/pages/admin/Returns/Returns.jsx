import { useEffect, useMemo, useState } from 'react';
import { useDebounce } from '../../../hooks/useDebounce';
import { getAdminReturns, adminReturnAction } from '../../../services/orderService';
import { useNotifications } from '../../../context/NotificationContext';
import Pagination from '../../../components/Pagination';
import { downloadCsv } from '../../../utils/csvExport';
import './Returns.css';

function label(value) {
    return String(value || '').replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatPrice(value) {
    return `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(value) {
    return value ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
}

function AdminReturns() {
    const { notify } = useNotifications();
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');

    const [typeFilter, setTypeFilter] = useState('all'); // all, returns, cancellations
    const [statusFilter, setStatusFilter] = useState('all');
    const [search, setSearch] = useState('');
    const debouncedSearch = useDebounce(search, 400);

    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(12);

    // Modal state for approving/rejecting
    const [actionModal, setActionModal] = useState({
        open: false,
        action: '', // 'approve' | 'reject' | 'complete'
        order: null,
        adminComment: '',
        submitting: false,
    });

    const [detailOrder, setDetailOrder] = useState(null);

    async function loadData() {
        setLoading(true);
        setError('');
        try {
            const params = {};
            if (typeFilter !== 'all') params.type = typeFilter;
            if (statusFilter !== 'all') params.status = statusFilter;
            if (debouncedSearch.trim()) params.search = debouncedSearch.trim();

            const data = await getAdminReturns(params);
            setOrders(data);
        } catch (err) {
            setError(err.response?.data?.detail || 'Failed to load returns and cancellations.');
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        loadData();
    }, [typeFilter, statusFilter, debouncedSearch]);

    // Metrics summary
    const metrics = useMemo(() => {
        const returns = orders.filter((o) => o.return_request);
        const cancellations = orders.filter((o) => o.cancellation || o.status === 'cancelled');
        const pending = returns.filter((o) => o.return_request?.status === 'pending');
        const approved = returns.filter((o) => o.return_request?.status === 'approved' || o.status === 'returned');
        const rejected = returns.filter((o) => o.return_request?.status === 'rejected');

        return {
            total: orders.length,
            pending: pending.length,
            approved: approved.length,
            rejected: rejected.length,
            cancelled: cancellations.length,
        };
    }, [orders]);

    function openActionModal(order, action) {
        setActionModal({
            open: true,
            action,
            order,
            adminComment: '',
            submitting: false,
        });
    }

    function exportReturns() {
        try {
            const rows = orders.map((order) => ({
                ...order,
                requestType: order.return_request ? 'Return request' : 'Cancellation',
                requestStatus: order.return_request?.status || (
                    order.status === 'returned' ? 'approved' : 'cancelled'
                ),
                reason: order.return_request?.reason || order.cancellation?.reason || '',
                adminComment: order.return_request?.admin_comment || '',
                itemNames: order.items.map((item) => (
                    item.product_name || item.combo_offer_title || 'Item'
                )).join('; '),
            }));
            downloadCsv('returns-report', rows, [
                { header: 'Order ID', value: (order) => order.id },
                { header: 'Request type', value: (order) => order.requestType },
                { header: 'Request status', value: (order) => order.requestStatus },
                { header: 'Order status', value: (order) => order.status },
                { header: 'Placed at', value: (order) => order.created_at },
                { header: 'Customer', value: (order) => order.customer_name },
                { header: 'Email', value: (order) => order.customer_email },
                { header: 'Phone', value: (order) => order.customer_phone },
                { header: 'Payment method', value: (order) => order.payment_method },
                { header: 'Payment status', value: (order) => order.payment_status },
                { header: 'Total amount', value: (order) => order.total_amount },
                { header: 'Items', value: (order) => order.itemNames },
                { header: 'Reason', value: (order) => order.reason },
                { header: 'Admin comment', value: (order) => order.adminComment },
            ]);
        } catch {
            setError('Could not download the returns report.');
        }
    }

    async function handleConfirmAction(e) {
        e.preventDefault();
        const { order, action, adminComment } = actionModal;
        if (!order) return;

        if (action === 'reject' && !adminComment.trim()) {
            notify('Please provide a reason for rejecting the return.', 'error');
            return;
        }
        if (action === 'complete' && !adminComment.trim()) {
            notify('Please confirm the verification details for the received return.', 'error');
            return;
        }

        setActionModal((prev) => ({ ...prev, submitting: true }));
        try {
            const updated = await adminReturnAction(order.id, {
                action,
                admin_comment: adminComment,
            });

            // Update in place
            setOrders((current) => current.map((item) => (item.id === updated.id ? updated : item)));
            const msg = action === 'approve'
                ? `Return for Order #${order.id} approved.`
                : action === 'complete'
                    ? `Return for Order #${order.id} received and refunded.`
                    : `Return for Order #${order.id} has been rejected.`;
            setNotice(msg);
            notify(msg, action === 'reject' ? 'info' : 'success');
            setActionModal({ open: false, action: '', order: null, adminComment: '', submitting: false });
        } catch (err) {
            const errorMsg = err.response?.data?.detail || 'Failed to process return action.';
            notify(errorMsg, 'error');
            setActionModal((prev) => ({ ...prev, submitting: false }));
        }
    }

    // Pagination
    const paginatedOrders = useMemo(() => {
        const start = (page - 1) * pageSize;
        return orders.slice(start, start + pageSize);
    }, [orders, page, pageSize]);

    return (
        <div className="admin-page admin-returns-page">
            <div className="admin-page-heading">
                <div>
                    <h2>Returns & Cancellations</h2>
                    <p>Manage product return requests, allow/reject returns to restore inventory, and track cancelled orders.</p>
                </div>
            </div>

            {notice && <p className="admin-notice" role="status">{notice}</p>}
            {error && <p className="admin-error" role="alert">{error}</p>}

            {/* Metrics */}
            <section className="admin-returns-metrics" aria-label="Returns summary">
                <div><span>Total Requests</span><strong>{metrics.total}</strong></div>
                <div className="metric-pending"><span>Pending Approval</span><strong>{metrics.pending}</strong></div>
                <div className="metric-approved"><span>Approved Returns</span><strong>{metrics.approved}</strong></div>
                <div className="metric-rejected"><span>Rejected Returns</span><strong>{metrics.rejected}</strong></div>
                <div><span>Cancelled Orders</span><strong>{metrics.cancelled}</strong></div>
            </section>

            {/* Filters */}
            <section className="admin-returns-filters" aria-label="Return filters">
                <label className="admin-returns-search">
                    Search
                    <input
                        type="search"
                        value={search}
                        onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                        placeholder="Order #, customer, email, item, reason"
                    />
                </label>
                <label>
                    Type
                    <select value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }}>
                        <option value="all">All (Returns & Cancellations)</option>
                        <option value="returns">Return Requests Only</option>
                        <option value="cancellations">Cancelled Orders Only</option>
                    </select>
                </label>
                <label>
                    Status
                    <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
                        <option value="all">All Statuses</option>
                        <option value="pending">Pending Approval</option>
                        <option value="approved">Approved</option>
                        <option value="rejected">Rejected</option>
                        <option value="completed">Completed</option>
                        <option value="cancelled">Cancelled</option>
                    </select>
                </label>
                {(typeFilter !== 'all' || statusFilter !== 'all' || search) && (
                    <button
                        type="button"
                        className="admin-clear-filters"
                        onClick={() => {
                            setTypeFilter('all');
                            setStatusFilter('all');
                            setSearch('');
                            setPage(1);
                        }}
                    >
                        Clear filters
                    </button>
                )}
            </section>

            <section className="admin-returns-toolbar" aria-live="polite">
                <div>
                    <h3>{typeFilter === 'cancellations' ? 'Cancellation records' : typeFilter === 'returns' ? 'Return requests' : 'Returns and cancellations'}</h3>
                    <p>{orders.length} {orders.length === 1 ? 'record' : 'records'} in this view</p>
                </div>
                <button
                    type="button"
                    className="admin-secondary-button"
                    onClick={exportReturns}
                    disabled={loading || orders.length === 0}
                >
                    Download CSV
                </button>
            </section>

            <div className="return-request-list">
                {paginatedOrders.map((order) => {
                    const isReturn = !!order.return_request;
                    const returnStatus = order.return_request?.status || (order.status === 'returned' ? 'approved' : 'cancelled');
                    const reason = order.return_request?.reason || order.cancellation?.reason || 'No reason provided';
                    const adminNote = order.return_request?.admin_comment;

                    return (
                        <article key={order.id} className={`return-request-card ${returnStatus}-card`}>
                            <div className="return-order-block">
                                <strong>Order #{order.id}</strong>
                                <small>{formatDate(order.created_at)}</small>
                                <span className="return-request-kind">
                                    {isReturn ? 'Return request' : 'Cancellation'}
                                </span>
                                <strong style={{ marginTop: '.65rem' }}>{formatPrice(order.total_amount)}</strong>
                                <small>{label(order.payment_method)} · {label(order.payment_status)}</small>
                            </div>

                            <div className="return-customer-block">
                                <strong>{order.customer_name || 'Customer'}</strong>
                                <small>{order.customer_email}</small>
                                <small>{order.customer_phone || 'No phone number'}</small>
                                <div className="return-items-list">
                                    {order.items.map((item) => (
                                        <div key={item.id} className="return-item-row">
                                            <img src={item.product_image || '/placeholder.png'} alt="" className="return-item-thumb" />
                                            <div className="return-item-info">
                                                <strong>{item.product_name || item.combo_offer_title || 'Item'}</strong>
                                                <small>{formatPrice(item.price)}</small>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div className="return-reason-block">
                                <span className="return-reason-label">Customer reason</span>
                                <p className="return-reason-text">{reason}</p>
                                {adminNote && (
                                    <div className="return-admin-comment">
                                        <strong>Admin note:</strong> {adminNote}
                                    </div>
                                )}
                            </div>

                            <div className="return-request-actions">
                                <span className={`return-status-pill status-${returnStatus}`}>
                                    {isReturn ? label(returnStatus) : 'Cancelled'}
                                </span>
                                <div className="return-action-buttons">
                                    {isReturn && order.return_request?.status === 'pending' && (
                                        <>
                                            <button type="button" className="action-allow-btn" onClick={() => openActionModal(order, 'approve')}>
                                                Allow
                                            </button>
                                            <button type="button" className="action-reject-btn" onClick={() => openActionModal(order, 'reject')}>
                                                Reject
                                            </button>
                                        </>
                                    )}
                                    {isReturn && order.return_request?.status === 'approved' && (
                                        <button
                                            type="button"
                                            className="action-allow-btn"
                                            onClick={() => openActionModal(order, 'complete')}
                                        >
                                            Received & Refund
                                        </button>
                                    )}
                                    <button type="button" className="action-view-btn" onClick={() => setDetailOrder(order)}>
                                        View
                                    </button>
                                </div>
                            </div>
                        </article>
                    );
                })}

                {loading && <p className="admin-empty">Loading returns and cancellations…</p>}
                {!loading && paginatedOrders.length === 0 && (
                    <p className="admin-empty">No return requests or cancelled orders found.</p>
                )}
            </div>

            {!loading && orders.length > 0 && (
                <Pagination
                    page={page}
                    pageSize={pageSize}
                    count={orders.length}
                    onPageChange={(p) => setPage(p)}
                    onPageSizeChange={(s) => { setPageSize(s); setPage(1); }}
                />
            )}

            {/* Action Modal (Approve / Reject / Complete) */}
            {actionModal.open && (
                <div className="return-modal-backdrop" onClick={() => !actionModal.submitting && setActionModal({ open: false, action: '', order: null, adminComment: '', submitting: false })}>
                    <div className="return-modal-card" onClick={(e) => e.stopPropagation()}>
                        <div className="return-modal-header">
                            <h3>
                                {actionModal.action === 'approve'
                                    ? 'Allow & Approve Return'
                                    : actionModal.action === 'complete'
                                        ? 'Confirm Received Return & Refund'
                                        : 'Reject Return Request'}
                            </h3>
                            <p>
                                {actionModal.action === 'approve'
                                    ? `Approval allows the customer to return the item. Refund is processed only after receipt and verification.`
                                    : actionModal.action === 'complete'
                                        ? `Completing this action credits the refund to the customer's wallet and restocks the item.`
                                        : `Provide a reason to explain to the customer why the return for Order #${actionModal.order?.id} is rejected.`}
                            </p>
                        </div>
                        <form onSubmit={handleConfirmAction} className="return-modal-body">
                            <div className="return-modal-summary">
                                <div><span>Customer:</span><strong>{actionModal.order?.customer_name} ({actionModal.order?.customer_email})</strong></div>
                                <div><span>Order Total:</span><strong>{formatPrice(actionModal.order?.total_amount)}</strong></div>
                                <div><span>Customer Reason:</span><span>{actionModal.order?.return_request?.reason}</span></div>
                            </div>

                            <label>
                                <span style={{ fontSize: '0.85rem', fontWeight: 600, display: 'block', marginBottom: '0.35rem' }}>
                                    {actionModal.action === 'approve'
                                        ? 'Admin note (optional):'
                                        : actionModal.action === 'complete'
                                            ? 'Verification details (required):'
                                            : 'Reason for rejection (required):'}
                                </span>
                                <textarea
                                    rows="3"
                                    required={actionModal.action !== 'approve'}
                                    value={actionModal.adminComment}
                                    onChange={(e) => setActionModal({ ...actionModal, adminComment: e.target.value })}
                                    placeholder={
                                        actionModal.action === 'approve'
                                            ? 'e.g. Return approved.'
                                            : actionModal.action === 'complete'
                                                ? 'e.g. Item received, inspected, and verified.'
                                                : 'e.g. Product returned outside policy or item damaged.'
                                    }
                                />
                            </label>

                            <div className="return-modal-actions">
                                <button
                                    type="button"
                                    className="return-modal-cancel"
                                    disabled={actionModal.submitting}
                                    onClick={() => setActionModal({ open: false, action: '', order: null, adminComment: '', submitting: false })}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className={actionModal.action === 'reject' ? 'return-modal-submit-reject' : 'return-modal-submit-approve'}
                                    disabled={actionModal.submitting}
                                >
                                    {actionModal.submitting
                                        ? 'Processing…'
                                        : actionModal.action === 'approve'
                                            ? 'Confirm & Allow Return'
                                            : actionModal.action === 'complete'
                                                ? 'Confirm Received & Refund'
                                                : 'Confirm Rejection'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Order Details Modal */}
            {detailOrder && (
                <div className="return-modal-backdrop" onClick={() => setDetailOrder(null)}>
                    <div className="return-modal-card" style={{ maxWidth: '600px' }} onClick={(e) => e.stopPropagation()}>
                        <div className="return-modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem' }}>
                            <div>
                                <h3>Order #{detailOrder.id} Details</h3>
                                <p>Placed on {formatDate(detailOrder.created_at)}</p>
                            </div>
                            <button type="button" aria-label="Close order details" onClick={() => setDetailOrder(null)} style={{ background: '#f1f5f9', border: 'none', borderRadius: '50%', width: '32px', height: '32px', color: '#475569', cursor: 'pointer' }}>×</button>
                        </div>
                        <div className="return-modal-body">
                            <div className="return-modal-summary">
                                <div><span>Customer:</span><strong>{detailOrder.customer_name}</strong></div>
                                <div><span>Email:</span><span>{detailOrder.customer_email}</span></div>
                                <div><span>Phone:</span><span>{detailOrder.customer_phone || 'None'}</span></div>
                                <div><span>Status:</span><strong>{label(detailOrder.status)}</strong></div>
                                <div><span>Payment:</span><span>{label(detailOrder.payment_method)} ({label(detailOrder.payment_status)})</span></div>
                                {detailOrder.address_details && (
                                    <div><span>Delivery to:</span><span>{detailOrder.address_details.city}, {detailOrder.address_details.state} {detailOrder.address_details.pincode}</span></div>
                                )}
                            </div>

                            <h4>Order Items</h4>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', maxHeight: '200px', overflowY: 'auto' }}>
                                {detailOrder.items.map((item) => (
                                    <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: '1rem', padding: '0.5rem', background: '#f9fafb', borderRadius: '8px' }}>
                                        <img src={item.product_image || '/placeholder.png'} alt={item.product_name} style={{ width: '50px', height: '50px', objectFit: 'cover', borderRadius: '6px' }} />
                                        <div style={{ flex: 1 }}>
                                            <strong style={{ fontSize: '0.9rem' }}>{item.product_name || item.combo_offer_title}</strong>
                                            <div style={{ fontSize: '0.8rem', color: '#6b7280' }}>Price: {formatPrice(item.price)}</div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                        <div className="return-modal-actions">
                            <button type="button" className="return-modal-cancel" onClick={() => setDetailOrder(null)}>Close</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default AdminReturns;
