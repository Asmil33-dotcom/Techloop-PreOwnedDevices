import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDebounce } from '../../../hooks/useDebounce';
import api from '../../../services/api';
import { useNotifications } from '../../../context/NotificationContext';
import Pagination from '../../../components/Pagination';
import { downloadCsv, fetchAllPages } from '../../../utils/csvExport';
import './Orders.css';

const ORDER_STATUSES = ['pending', 'confirmed', 'shipped', 'out_for_delivery', 'delivered', 'return_requested', 'returned', 'cancelled'];
const ORDER_STATUS_TRANSITIONS = {
    pending: ['confirmed', 'shipped', 'out_for_delivery', 'delivered', 'cancelled'],
    confirmed: ['shipped', 'out_for_delivery', 'delivered', 'cancelled'],
    shipped: ['out_for_delivery', 'delivered'],
    out_for_delivery: ['delivered'],
    delivered: ['return_requested'],
    return_requested: ['returned'],
    returned: [],
    cancelled: []
};
const PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'cod', 'refunded'];
const EMPTY_TRACKING_DETAILS = {
    carrier_name: '',
    tracking_number: '',
    tracking_url: '',
    estimated_delivery_date: ''
};
const EMPTY_ORDER_METRICS = {
    total: 0,
    pending: 0,
    processing: 0,
    revenue: 0
};

function label(value) {
    return String(value || '').replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function statusActionLabel(status) {
    return status === 'returned' ? 'Confirm Return' : label(status);
}

function formatPrice(value) {
    return `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(value) {
    return value ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
}

function StatusDropdownButton({
    currentStatus,
    returnRequest,
    onStatusChange,
    isUpdating,
    disabled,
    isOpen,
    onToggle,
    openUpward = false,
}) {
    const dropdownRef = useRef(null);
    const availableStatuses = (ORDER_STATUS_TRANSITIONS[currentStatus] || []).filter((status) => {
        if (status === 'return_requested') return !returnRequest;
        if (status === 'returned') return returnRequest?.status === 'pending';
        return true;
    });

    useEffect(() => {
        function handleClickOutside(event) {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                if (isOpen) onToggle(false);
            }
        }
        function handleKeyDown(event) {
            if (event.key === 'Escape' && isOpen) {
                onToggle(false);
            }
        }
        if (isOpen) {
            document.addEventListener('mousedown', handleClickOutside);
            document.addEventListener('keydown', handleKeyDown);
        }
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOpen, onToggle]);

    const handleSelect = (status) => {
        onToggle(false);
        if (status !== currentStatus) {
            onStatusChange(status);
        }
    };

    return (
        <div
            className={`admin-status-dropdown-container${isOpen ? ' is-open' : ''}`}
            ref={dropdownRef}
        >
            <button
                type="button"
                className={`admin-status-button status-${currentStatus}${isOpen ? ' is-open' : ''}`}
                onClick={() => !disabled && !isUpdating && onToggle(!isOpen)}
                disabled={disabled || isUpdating || availableStatuses.length === 0}
                aria-haspopup="listbox"
                aria-expanded={isOpen}
                title={availableStatuses.length ? `Status: ${label(currentStatus)}. Click to change.` : 'This status cannot be changed directly.'}
            >
                <span className="status-dot" aria-hidden="true" />
                <span className="status-label">{label(currentStatus)}</span>
                {isUpdating ? (
                    <span className="status-spinner" aria-hidden="true" />
                ) : (
                    <svg
                        className="status-chevron"
                        viewBox="0 0 20 20"
                        fill="currentColor"
                        aria-hidden="true"
                    >
                        <path
                            fillRule="evenodd"
                            d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z"
                            clipRule="evenodd"
                        />
                    </svg>
                )}
            </button>

            {isOpen && (
                <div
                    className={`admin-status-menu${openUpward ? ' open-upward' : ''}`}
                    role="listbox"
                    aria-label="Available order status transitions"
                >
                    <div className="admin-status-menu-header">Change Status</div>
                    {availableStatuses.map((status) => (
                        <button
                            key={status}
                            type="button"
                            role="option"
                            aria-selected="false"
                            className={`admin-status-menu-item status-item-${status}`}
                            onClick={() => handleSelect(status)}
                        >
                            <span className={`status-menu-dot dot-${status}`} aria-hidden="true" />
                            <span className="status-menu-text">{statusActionLabel(status)}</span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

function AdminOrders() {
    const { notify, confirm } = useNotifications();
    const [orders, setOrders] = useState([]);
    const [returnRequestOrder, setReturnRequestOrder] = useState(null);
    const [returnReason, setReturnReason] = useState('');
    const [totalOrderCount, setTotalOrderCount] = useState(0);
    const [metrics, setMetrics] = useState(EMPTY_ORDER_METRICS);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [paymentFilter, setPaymentFilter] = useState('');
    const [sortBy, setSortBy] = useState('newest');
    const [selectedOrder, setSelectedOrder] = useState(null);
    const [trackingDetails, setTrackingDetails] = useState(EMPTY_TRACKING_DETAILS);
    const [loading, setLoading] = useState(true);
    const [exporting, setExporting] = useState(false);
    const [saving, setSaving] = useState(false);
    const [updatingOrderId, setUpdatingOrderId] = useState(null);
    const [openDropdownId, setOpenDropdownId] = useState(null);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(12);

    const debouncedSearch = useDebounce(search, 400);

    const loadOrders = useCallback((searchValue, requestedPage = page) => {
        api.get('orders/admin/', {
            params: {
                search: searchValue.trim(),
                status: statusFilter,
                payment_method: paymentFilter,
                sort: sortBy,
                page: requestedPage,
                page_size: pageSize
            }
        })
            .then((response) => {
                setOrders(response.data.results);
                setTotalOrderCount(response.data.count);
                setMetrics({ ...EMPTY_ORDER_METRICS, ...response.data.metrics });
                setError('');
            })
            .catch((requestError) => {
                const detail = requestError.response?.data?.detail;
                if (
                    requestError.response?.status === 404
                    && requestedPage > 1
                    && typeof detail === 'string'
                    && detail.startsWith('Invalid page')
                ) {
                    setPage(requestedPage - 1);
                    return;
                }
                setError('We couldn’t load orders.');
            })
            .finally(() => setLoading(false));
    }, [page, pageSize, paymentFilter, sortBy, statusFilter]);

    useEffect(() => {
        loadOrders(debouncedSearch);
    }, [debouncedSearch, loadOrders]);

    async function handleStatusChange(order, newStatus) {
        if (!order || order.status === newStatus) return;

        if (newStatus === 'return_requested') {
            setReturnRequestOrder(order);
            setReturnReason('');
            return;
        }

        if (newStatus === 'cancelled') {
            const shouldCancel = await confirm({
                title: `Cancel Order #${order.id}?`,
                message: `Are you sure you want to cancel Order #${order.id}? This will mark the order as cancelled.`,
                confirmLabel: 'Cancel order',
                cancelLabel: 'Keep current status',
                danger: true,
            });
            if (!shouldCancel) return;
        }

        if (newStatus === 'returned') {
            const shouldConfirmReturn = await confirm({
                title: `Confirm Return for Order #${order.id}?`,
                message: 'This will confirm the return, refund payment when applicable, and restock the items.',
                confirmLabel: 'Confirm return',
                cancelLabel: 'Keep return pending',
            });
            if (!shouldConfirmReturn) return;
        }

        setUpdatingOrderId(order.id);
        setError('');
        try {
            const response = newStatus === 'returned'
                ? await api.post(`orders/admin/returns/${order.id}/action/`, { action: 'approve' })
                : await api.patch(`orders/admin/${order.id}/`, { status: newStatus });
            const updated = response.data;
            setOrders((current) => current.map((item) => (item.id === updated.id ? updated : item)));
            if (selectedOrder && selectedOrder.id === updated.id) {
                setSelectedOrder(updated);
            }
            if (page === 1) {
                loadOrders(debouncedSearch, 1);
            } else {
                setPage(1);
            }
            const successMsg = `Order #${updated.id} status changed to ${label(updated.status)}.`;
            setNotice(successMsg);
            notify(successMsg, 'success');
        } catch (requestError) {
            const errorMsg = requestError.response?.data?.detail || `Failed to update status for order #${order.id}.`;
            setError(errorMsg);
            notify(errorMsg, 'error');
        } finally {
            setUpdatingOrderId(null);
        }
    }

    async function createReturnRequest(event) {
        event.preventDefault();
        if (!returnRequestOrder) return;

        const reason = returnReason.trim();
        if (!reason) {
            setError('A reason is required to create a return request.');
            return;
        }

        setUpdatingOrderId(returnRequestOrder.id);
        setError('');
        try {
            const response = await api.patch(`orders/admin/${returnRequestOrder.id}/`, {
                status: 'return_requested',
                return_reason: reason
            });
            const updated = response.data;
            setOrders((current) => current.map((item) => (item.id === updated.id ? updated : item)));
            if (selectedOrder && selectedOrder.id === updated.id) {
                setSelectedOrder(updated);
            }
            setReturnRequestOrder(null);
            setReturnReason('');
            if (page === 1) {
                loadOrders(debouncedSearch, 1);
            } else {
                setPage(1);
            }
            const successMsg = `Return requested for Order #${updated.id}.`;
            setNotice(successMsg);
            notify(successMsg, 'success');
        } catch (requestError) {
            const errorMsg = requestError.response?.data?.detail || 'Failed to create the return request.';
            setError(errorMsg);
            notify(errorMsg, 'error');
        } finally {
            setUpdatingOrderId(null);
        }
    }

    async function updateOrder(field, value) {
        if (!selectedOrder || selectedOrder[field] === value) return;
        if (field === 'status') {
            return handleStatusChange(selectedOrder, value);
        }

        setSaving(true);
        try {
            const response = await api.patch(`orders/admin/${selectedOrder.id}/`, { [field]: value });
            const updated = response.data;
            setOrders((current) => current.map((order) => (order.id === updated.id ? updated : order)));
            setSelectedOrder(updated);
            const successMsg = `Order #${updated.id} updated.`;
            setNotice(successMsg);
            notify(successMsg, 'success');
            setError('');
        } catch (requestError) {
            const errorMsg = requestError.response?.data?.detail || 'We couldn’t update the order.';
            setError(errorMsg);
            notify(errorMsg, 'error');
        } finally {
            setSaving(false);
        }
    }

    function openOrderDetails(order) {
        setSelectedOrder(order);
        setTrackingDetails({
            carrier_name: order.carrier_name || '',
            tracking_number: order.tracking_number || '',
            tracking_url: order.tracking_url || '',
            estimated_delivery_date: order.estimated_delivery_date || ''
        });
    }

    async function saveTrackingDetails(event) {
        event.preventDefault();
        if (!selectedOrder) return;

        setSaving(true);
        setError('');
        const payload = {
            ...trackingDetails,
            estimated_delivery_date: trackingDetails.estimated_delivery_date || null
        };

        try {
            const response = await api.patch(
                `orders/admin/${selectedOrder.id}/`,
                payload
            );
            const updated = response.data;
            setOrders((current) => current.map((order) => (
                order.id === updated.id ? updated : order
            )));
            setSelectedOrder(updated);
            setTrackingDetails({
                carrier_name: updated.carrier_name || '',
                tracking_number: updated.tracking_number || '',
                tracking_url: updated.tracking_url || '',
                estimated_delivery_date: updated.estimated_delivery_date || ''
            });
            const successMsg = `Tracking details for Order #${updated.id} updated.`;
            setNotice(successMsg);
            notify(successMsg, 'success');
        } catch (requestError) {
            const responseData = requestError.response?.data;
            const validationMessage = responseData
                ? Object.values(responseData)
                    .flat()
                    .find((message) => typeof message === 'string')
                : null;
            const errorMsg = responseData?.detail
                || validationMessage
                || 'We couldn’t update the tracking details.';
            setError(errorMsg);
            notify(errorMsg, 'error');
        } finally {
            setSaving(false);
        }
    }

    function clearFilters() {
        if (search || statusFilter || paymentFilter || page !== 1) {
            setLoading(true);
        }
        setSearch('');
        setStatusFilter('');
        setPaymentFilter('');
        setPage(1);
    }

    async function exportOrders() {
        setExporting(true);
        setError('');
        try {
            const rows = await fetchAllPages(
                async (params) => {
                    const response = await api.get('orders/admin/', { params });
                    return response.data;
                },
                {
                    search: debouncedSearch.trim(),
                    status: statusFilter,
                    payment_method: paymentFilter,
                    sort: sortBy,
                },
            );
            downloadCsv('orders-report', rows, [
                { header: 'Order ID', value: (order) => order.id },
                { header: 'Placed at', value: (order) => order.created_at },
                { header: 'Customer', value: (order) => order.customer_name },
                { header: 'Email', value: (order) => order.customer_email },
                { header: 'Phone', value: (order) => order.customer_phone },
                { header: 'Items', value: (order) => order.items.map((item) => item.product_name || item.combo_offer_title).join('; ') },
                { header: 'Order status', value: (order) => order.status },
                { header: 'Payment method', value: (order) => order.payment_method },
                { header: 'Payment status', value: (order) => order.payment_status },
                { header: 'Total amount', value: (order) => order.total_amount },
                { header: 'Shipping charge', value: (order) => order.shipment_charge },
                { header: 'Carrier', value: (order) => order.carrier_name },
                { header: 'Tracking number', value: (order) => order.tracking_number },
            ]);
            notify(`Downloaded ${rows.length} matching orders.`, 'success');
        } catch (exportError) {
            setError(exportError.response?.data?.detail || 'Could not download the orders report.');
            notify('Could not download the orders report.', 'error');
        } finally {
            setExporting(false);
        }
    }

    return (
        <div className="admin-page admin-orders-page">
            <div className="admin-page-heading">
                <div>
                    <h2>Orders</h2>
                    <p>Track orders, payments, delivery progress, and customer details.</p>
                </div>
                <div className="admin-header-actions">
                    <button
                        type="button"
                        className="admin-secondary-button"
                        onClick={exportOrders}
                        disabled={loading || exporting || totalOrderCount === 0}
                    >
                        {exporting ? 'Preparing CSV…' : 'Download CSV'}
                    </button>
                    <Link className="admin-secondary-button" to="/admin/returns">
                        Returns & Cancellations
                    </Link>
                </div>
            </div>
            {notice && <p className="admin-notice" role="status">{notice}</p>}
            {error && <p className="admin-error" role="alert">{error}</p>}
            <section className="admin-order-metrics" aria-label="Order summary">
                <div><span>Total orders</span><strong>{metrics.total}</strong></div>
                <div><span>Awaiting action</span><strong>{metrics.pending}</strong></div>
                <div><span>In progress</span><strong>{metrics.processing}</strong></div>
                <div><span>Order value</span><strong>{formatPrice(metrics.revenue)}</strong></div>
            </section>
            <section className="admin-order-filters" aria-label="Order filters">
                <label className="admin-order-search">
                    Search orders
                    <input
                        type="search"
                        value={search}
                            onChange={(event) => { setLoading(true); setSearch(event.target.value); setPage(1); }}
                        placeholder="Order ID, customer, email, or item"
                    />
                </label>
                <label>
                    Status
                    <select value={statusFilter} onChange={(event) => { setLoading(true); setStatusFilter(event.target.value); setPage(1); }}>
                        <option value="">All statuses</option>
                        {ORDER_STATUSES.map((status) => (
                            <option value={status} key={status}>{label(status)}</option>
                        ))}
                    </select>
                </label>
                <label>
                    Payment
                    <select value={paymentFilter} onChange={(event) => { setLoading(true); setPaymentFilter(event.target.value); setPage(1); }}>
                        <option value="">All methods</option>
                        <option value="cod">Cash on Delivery</option>
                        <option value="upi">UPI</option>
                        <option value="wallet">Wallet</option>
                        <option value="razorpay">Razorpay</option>
                    </select>
                </label>
                <label>
                    Sort by
                    <select
                        value={sortBy}
                        onChange={(event) => {
                            setLoading(true);
                            setSortBy(event.target.value);
                            setPage(1);
                        }}
                    >
                        <option value="newest">Newest first</option>
                        <option value="oldest">Oldest first</option>
                        <option value="highest_total">Highest total</option>
                        <option value="lowest_total">Lowest total</option>
                    </select>
                </label>
                <button type="button" className="admin-clear-filters" onClick={clearFilters}>
                    Clear filters
                </button>
            </section>
            <div className="admin-table-card admin-orders-table">
                <table>
                    <thead>
                        <tr>
                            <th>Order</th>
                            <th>Customer</th>
                            <th>Items</th>
                            <th>Payment</th>
                            <th>Status</th>
                            <th>Total</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {orders.map((order, index) => {
                            const isUpdating = updatingOrderId === order.id;
                            const isDropdownOpen = openDropdownId === order.id;
                            return (
                                <tr key={order.id}>
                                    <td>
                                        <strong>#{order.id}</strong>
                                        <small>{formatDate(order.created_at)}</small>
                                    </td>
                                    <td>
                                        <strong>{order.customer_name}</strong>
                                        <small>{order.customer_email}</small>
                                    </td>
                                    <td>{order.items.length} {order.items.length === 1 ? 'item' : 'items'}</td>
                                    <td>
                                        <span className="admin-order-payment">{label(order.payment_method)}</span>
                                        <small>{label(order.payment_status)}</small>
                                    </td>
                                    <td
                                        className="admin-order-status-cell"
                                        style={{ zIndex: isDropdownOpen ? 50 : 'auto', position: 'relative' }}
                                    >
                                        <StatusDropdownButton
                                            currentStatus={order.status}
                                            returnRequest={order.return_request}
                                            onStatusChange={(newStatus) => handleStatusChange(order, newStatus)}
                                            isUpdating={isUpdating}
                                            isOpen={isDropdownOpen}
                                            onToggle={(open) => setOpenDropdownId(open ? order.id : null)}
                                            openUpward={index >= orders.length - 2 && orders.length > 2}
                                        />
                                    </td>
                                    <td><strong>{formatPrice(order.total_amount)}</strong></td>
                                    <td>
                                        <button
                                            type="button"
                                            className="admin-order-view"
                                            onClick={() => openOrderDetails(order)}
                                        >
                                            View order
                                        </button>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
                {!loading && totalOrderCount === 0 && <p className="admin-empty">No orders match the selected filters.</p>}
                {loading && <p className="admin-empty">Loading orders…</p>}
            </div>
            {!loading && !error && totalOrderCount > 0 && (
                <Pagination
                    page={page}
                    pageSize={pageSize}
                    count={totalOrderCount}
                    onPageChange={(nextPage) => { setLoading(true); setPage(nextPage); }}
                    onPageSizeChange={(size) => { setLoading(true); setPageSize(size); setPage(1); }}
                />
            )}

            {selectedOrder && (
                <div
                    className="admin-order-modal-backdrop"
                    role="presentation"
                    onMouseDown={() => !saving && !updatingOrderId && setSelectedOrder(null)}
                >
                    <section
                        className="admin-order-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="order-details-title"
                        onMouseDown={(event) => event.stopPropagation()}
                    >
                        <div className="admin-order-modal-heading">
                            <div>
                                <p>Order #{selectedOrder.id}</p>
                                <h3 id="order-details-title">Order details</h3>
                            </div>
                            <button
                                type="button"
                                aria-label="Close order details"
                                onClick={() => setSelectedOrder(null)}
                                disabled={saving || updatingOrderId === selectedOrder.id}
                            >
                                ×
                            </button>
                        </div>
                        <div className="admin-order-detail-grid">
                            <section>
                                <h4>Customer</h4>
                                <strong>{selectedOrder.customer_name}</strong>
                                <span>{selectedOrder.customer_email}</span>
                                <span>{selectedOrder.customer_phone || 'No phone number'}</span>
                            </section>
                            <section>
                                <h4>Delivery address</h4>
                                {selectedOrder.address_details ? (
                                    <address>
                                        <strong>{selectedOrder.address_details.full_name}</strong>
                                        <span>{selectedOrder.address_details.address_line1}</span>
                                        {selectedOrder.address_details.address_line2 && (
                                            <span>{selectedOrder.address_details.address_line2}</span>
                                        )}
                                        <span>
                                            {selectedOrder.address_details.city}, {selectedOrder.address_details.state} {selectedOrder.address_details.pincode}
                                        </span>
                                        <span>{selectedOrder.address_details.phone}</span>
                                    </address>
                                ) : (
                                    <span>Address unavailable</span>
                                )}
                            </section>
                            <section>
                                <h4>Order status</h4>
                                <div className="modal-status-wrapper">
                                    <StatusDropdownButton
                                        currentStatus={selectedOrder.status}
                                        returnRequest={selectedOrder.return_request}
                                        onStatusChange={(newStatus) => handleStatusChange(selectedOrder, newStatus)}
                                        isUpdating={saving || updatingOrderId === selectedOrder.id}
                                        disabled={saving || updatingOrderId === selectedOrder.id}
                                        isOpen={openDropdownId === `modal-${selectedOrder.id}`}
                                        onToggle={(open) => setOpenDropdownId(open ? `modal-${selectedOrder.id}` : null)}
                                        openUpward={false}
                                    />
                                </div>
                            </section>
                            <section>
                                <h4>Payment</h4>
                                <span>{label(selectedOrder.payment_method)}</span>
                                <select
                                    value={selectedOrder.payment_status}
                                    onChange={(event) => updateOrder('payment_status', event.target.value)}
                                    disabled={saving}
                                >
                                    {PAYMENT_STATUSES.map((status) => (
                                        <option key={status} value={status}>
                                            {label(status)}
                                        </option>
                                    ))}
                                </select>
                            </section>
                        </div>
                        <form className="admin-order-tracking" onSubmit={saveTrackingDetails}>
                            <h4>Shipment tracking</h4>
                            <div className="admin-order-tracking-fields">
                                <label>
                                    Carrier
                                    <input
                                        type="text"
                                        name="carrier_name"
                                        value={trackingDetails.carrier_name}
                                        onChange={(event) => setTrackingDetails((current) => ({
                                            ...current,
                                            carrier_name: event.target.value
                                        }))}
                                        maxLength="100"
                                        disabled={saving || updatingOrderId === selectedOrder.id}
                                    />
                                </label>
                                <label>
                                    Tracking number
                                    <input
                                        type="text"
                                        name="tracking_number"
                                        value={trackingDetails.tracking_number}
                                        onChange={(event) => setTrackingDetails((current) => ({
                                            ...current,
                                            tracking_number: event.target.value
                                        }))}
                                        maxLength="100"
                                        disabled={saving || updatingOrderId === selectedOrder.id}
                                    />
                                </label>
                                <label>
                                    Tracking URL
                                    <input
                                        type="url"
                                        name="tracking_url"
                                        value={trackingDetails.tracking_url}
                                        onChange={(event) => setTrackingDetails((current) => ({
                                            ...current,
                                            tracking_url: event.target.value
                                        }))}
                                        maxLength="500"
                                        placeholder="https://"
                                        disabled={saving || updatingOrderId === selectedOrder.id}
                                    />
                                </label>
                                <label>
                                    Estimated delivery
                                    <input
                                        type="date"
                                        name="estimated_delivery_date"
                                        value={trackingDetails.estimated_delivery_date}
                                        onChange={(event) => setTrackingDetails((current) => ({
                                            ...current,
                                            estimated_delivery_date: event.target.value
                                        }))}
                                        disabled={saving || updatingOrderId === selectedOrder.id}
                                    />
                                </label>
                            </div>
                            <button
                                type="submit"
                                className="admin-primary-button"
                                disabled={saving || updatingOrderId === selectedOrder.id}
                            >
                                {saving ? 'Saving tracking…' : 'Save tracking details'}
                            </button>
                        </form>
                        <section className="admin-order-items">
                            <h4>Items</h4>
                            {selectedOrder.items.map((item) => (
                                <div key={item.id}>
                                    <span>{item.product_name || item.combo_offer_title || 'Order item'}</span>
                                    <strong>{formatPrice(item.price)}</strong>
                                </div>
                            ))}
                            <div className="admin-order-total">
                                <span>Total</span>
                                <strong>{formatPrice(selectedOrder.total_amount)}</strong>
                            </div>
                        </section>
                    </section>
                </div>
            )}
            {returnRequestOrder && (
                <div
                    className="admin-order-modal-backdrop"
                    role="presentation"
                    onMouseDown={() => updatingOrderId !== returnRequestOrder.id && setReturnRequestOrder(null)}
                >
                    <section
                        className="admin-order-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="return-request-title"
                        onMouseDown={(event) => event.stopPropagation()}
                    >
                        <div className="admin-order-modal-heading">
                            <div>
                                <p>Order #{returnRequestOrder.id}</p>
                                <h3 id="return-request-title">Create return request</h3>
                            </div>
                            <button
                                type="button"
                                aria-label="Close return request"
                                onClick={() => setReturnRequestOrder(null)}
                                disabled={updatingOrderId === returnRequestOrder.id}
                            >
                                ×
                            </button>
                        </div>
                        <form className="admin-order-tracking" onSubmit={createReturnRequest}>
                            <h4>A reason is required before this order can enter the return workflow.</h4>
                            <div className="admin-order-tracking-fields">
                                <label>
                                    Return reason
                                    <input
                                        type="text"
                                        value={returnReason}
                                        onChange={(event) => setReturnReason(event.target.value)}
                                        maxLength={1000}
                                        required
                                        disabled={updatingOrderId === returnRequestOrder.id}
                                    />
                                </label>
                            </div>
                            <div className="admin-header-actions">
                                <button
                                    type="button"
                                    className="admin-secondary-button"
                                    onClick={() => setReturnRequestOrder(null)}
                                    disabled={updatingOrderId === returnRequestOrder.id}
                                >
                                    Keep current status
                                </button>
                                <button
                                    type="submit"
                                    className="admin-primary-button"
                                    disabled={updatingOrderId === returnRequestOrder.id || !returnReason.trim()}
                                >
                                    {updatingOrderId === returnRequestOrder.id ? 'Creating request…' : 'Create return request'}
                                </button>
                            </div>
                        </form>
                    </section>
                </div>
            )}
        </div>
    );
}

export default AdminOrders;
