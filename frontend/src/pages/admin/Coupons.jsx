import { useCallback, useEffect, useState } from 'react';
import api from '../../services/api';
import Pagination from '../../components/Pagination';
import { useNotifications } from '../../context/NotificationContext';

const emptyCoupon = {
    code: '',
    discount_type: 'fixed',
    discount_value: '',
    min_order_amount: '',
    active: true
};

function asList(responseData) {
    return Array.isArray(responseData) ? responseData : responseData?.results || [];
}

function getErrorMessage(error, fallbackMessage) {
    const data = error.response?.data;
    return data?.message || (data && typeof data === 'object' ? Object.values(data).flat().join(' ') : fallbackMessage) || fallbackMessage;
}

function AdminCoupons() {
    const { confirm } = useNotifications();
    const [coupons, setCoupons] = useState([]);
    const [coupon, setCoupon] = useState(emptyCoupon);
    const [editingCouponId, setEditingCouponId] = useState(null);
    const [errorMessage, setErrorMessage] = useState('');
    const [notice, setNotice] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [couponBarEnabled, setCouponBarEnabled] = useState(true);
    const [isCouponBarSettingLoading, setIsCouponBarSettingLoading] = useState(true);
    const [isSavingCouponBarSetting, setIsSavingCouponBarSetting] = useState(false);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(12);
    const [pagination, setPagination] = useState({ count: 0 });

    const fetchCoupons = useCallback(async (pageNumber = page) => {
        const response = await api.get('coupons/', {
            params: { page: pageNumber, page_size: pageSize }
        });
        return response.data;
    }, [page, pageSize]);

    const loadCoupons = useCallback(async (pageNumber = page) => {
        const data = await fetchCoupons(pageNumber);
        const list = asList(data);
        setCoupons(list);
        setPagination({ count: data?.count ?? list.length });
    }, [fetchCoupons, page]);

    async function handleStatusChange(selectedCoupon, status) {
        try {
            const active = status === 'active';
            await api.patch(`coupons/${selectedCoupon.id}/`, { active });
            setCoupons((currentCoupons) => currentCoupons.map((item) => (
                item.id === selectedCoupon.id ? { ...item, active } : item
            )));
            setErrorMessage('');
            setNotice('Coupon status updated.');
        } catch (requestError) {
            setErrorMessage(getErrorMessage(requestError, 'We couldn’t update this coupon status.'));
        }
    }

    async function handleCouponBarToggle(enabled) {
        setIsSavingCouponBarSetting(true);
        try {
            const response = await api.patch('coupons/bar-settings/', { enabled });
            setCouponBarEnabled(response.data.enabled);
            showNotice(response.data.enabled
                ? 'Coupon bar is now visible on the home page.'
                : 'Coupon bar is now hidden from the home page.');
        } catch (requestError) {
            setErrorMessage(getErrorMessage(requestError, 'We couldn’t update the coupon bar setting.'));
        } finally {
            setIsSavingCouponBarSetting(false);
        }
    }

    useEffect(() => {
        let isCurrentRequest = true;
        fetchCoupons()
            .then((data) => {
                if (isCurrentRequest) {
                    const list = asList(data);
                    setCoupons(list);
                    setPagination({ count: data?.count ?? list.length });
                }
            })
            .catch(() => {
                if (isCurrentRequest) setErrorMessage('We couldn’t load coupons.');
            })
            .finally(() => {
                if (isCurrentRequest) setIsLoading(false);
            });

        api.get('coupons/bar-settings/')
            .then((response) => {
                if (isCurrentRequest) setCouponBarEnabled(response.data.enabled);
            })
            .catch((requestError) => {
                console.error('Failed to load coupon bar setting:', requestError);
                if (isCurrentRequest) setErrorMessage('We couldn’t load the coupon bar setting.');
            })
            .finally(() => {
                if (isCurrentRequest) setIsCouponBarSettingLoading(false);
            });

        return () => { isCurrentRequest = false; };
    }, [fetchCoupons]);

    function showNotice(message) {
        setNotice(message);
        setErrorMessage('');
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setIsSaving(true);
        setErrorMessage('');

        try {
            if (editingCouponId) {
                await api.patch(`coupons/${editingCouponId}/`, coupon);
            } else {
                await api.post('coupons/', coupon);
            }
            await loadCoupons();
            setCoupon(emptyCoupon);
            setEditingCouponId(null);
            showNotice(editingCouponId ? 'Coupon updated.' : 'Coupon added.');
        } catch (requestError) {
            setErrorMessage(getErrorMessage(requestError, 'We couldn’t save this coupon.'));
        } finally {
            setIsSaving(false);
        }
    }

    function handleEdit(selectedCoupon) {
        setCoupon({
            code: selectedCoupon.code,
            discount_type: selectedCoupon.discount_type || 'fixed',
            discount_value: selectedCoupon.discount_value,
            min_order_amount: selectedCoupon.min_order_amount,
            active: selectedCoupon.active
        });
        setEditingCouponId(selectedCoupon.id);
    }

    async function handleDelete(couponId) {
        const shouldDelete = await confirm({
            title: 'Delete coupon?',
            message: 'Are you sure you want to delete this coupon?',
            confirmLabel: 'Delete coupon',
            danger: true
        });
        if (!shouldDelete) return;
        try {
            await api.delete(`coupons/${couponId}/`);
            const nextPage = coupons.length === 1 && page > 1 ? page - 1 : page;
            if (nextPage !== page) setPage(nextPage);
            await loadCoupons(nextPage);
            showNotice('Coupon deleted.');
        } catch (requestError) {
            setErrorMessage(getErrorMessage(requestError, 'We couldn’t delete this coupon.'));
        }
    }

    return (
        <div className="admin-page">
            <div className="admin-page-heading">
                <div>
                    <h2>Coupons</h2>
                    <p>Manage discount coupons and promotional codes. Show or hide the home page coupon bar without deactivating coupons.</p>
                </div>
            </div>

            {notice && <p className="admin-notice" role="status">{notice}</p>}
            {errorMessage && <p className="admin-error" role="alert">{errorMessage}</p>}

            <div className="admin-card coupon-bar-settings">
                <h2>Home page coupon bar</h2>
                <p className="admin-helper-text">Control whether active coupons are promoted in the moving bar.</p>
                <label className="admin-checkbox-label">
                    <input
                        type="checkbox"
                        checked={couponBarEnabled}
                        disabled={isCouponBarSettingLoading || isSavingCouponBarSetting}
                        onChange={(event) => handleCouponBarToggle(event.target.checked)}
                    />
                    <span>
                        {isCouponBarSettingLoading
                            ? 'Loading setting…'
                            : isSavingCouponBarSetting
                                ? 'Saving…'
                                : 'Show coupon bar'}
                    </span>
                </label>
            </div>

            <form className="admin-card admin-category-form" onSubmit={handleSubmit}>
                <h2>{editingCouponId ? 'Edit coupon' : 'Add coupon'}</h2>
                <div className="admin-form-grid">
                    <label>
                        Coupon code
                        <input
                            required
                            value={coupon.code}
                            onChange={(e) => setCoupon({ ...coupon, code: e.target.value })}
                            placeholder="e.g. SAVE20"
                        />
                    </label>
                    <label>
                        Discount type
                        <select
                            value={coupon.discount_type}
                            onChange={(e) => setCoupon({ ...coupon, discount_type: e.target.value })}
                        >
                            <option value="fixed">Fixed Amount (₹)</option>
                            <option value="percentage">Percentage (%)</option>
                        </select>
                    </label>
                    <label>
                        Discount value
                        <input
                            required
                            type="number"
                            step="0.01"
                            value={coupon.discount_value}
                            onChange={(e) => setCoupon({ ...coupon, discount_value: e.target.value })}
                            placeholder={coupon.discount_type === 'percentage' ? 'e.g. 15' : 'e.g. 100'}
                        />
                    </label>
                    <label>
                        Min order amount
                        <input
                            required
                            type="number"
                            step="0.01"
                            value={coupon.min_order_amount}
                            onChange={(e) => setCoupon({ ...coupon, min_order_amount: e.target.value })}
                            placeholder="e.g. 500"
                        />
                    </label>
                </div>
                <div className="admin-form-actions">
                    <button className="admin-primary-button" disabled={isSaving}>
                        {isSaving ? 'Saving…' : editingCouponId ? 'Update coupon' : 'Add coupon'}
                    </button>
                    {editingCouponId && (
                        <button
                            className="admin-cancel-link"
                            type="button"
                            onClick={() => { setCoupon(emptyCoupon); setEditingCouponId(null); }}
                        >
                            Cancel
                        </button>
                    )}
                </div>
            </form>

            <div className="admin-table-card admin-category-table">
                <table>
                    <thead>
                        <tr>
                            <th>Code</th>
                            <th>Discount Type</th>
                            <th>Value</th>
                            <th>Min Order</th>
                            <th>Status</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {coupons.map((c) => (
                            <tr key={c.id}>
                                <td><strong>{c.code}</strong></td>
                                <td>{c.discount_type === 'percentage' ? 'Percentage' : 'Fixed Amount'}</td>
                                <td>{c.discount_type === 'percentage' ? `${c.discount_value}%` : `₹${c.discount_value}`}</td>
                                <td>₹{c.min_order_amount}</td>
                                <td>
                                    <select
                                        value={c.active ? 'active' : 'inactive'}
                                        aria-label={`Status for ${c.code}`}
                                        onChange={(event) => handleStatusChange(c, event.target.value)}
                                    >
                                        <option value="active">Active</option>
                                        <option value="inactive">Inactive</option>
                                    </select>
                                </td>
                                <td className="admin-table-actions">
                                    <button type="button" onClick={() => handleEdit(c)}>Edit</button>
                                    <button type="button" className="admin-delete-button" onClick={() => handleDelete(c.id)}>Delete</button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {!isLoading && !coupons.length && <p className="admin-empty">No coupons yet.</p>}
            </div>
            {!isLoading && !errorMessage && pagination.count > 0 && (
                <Pagination
                    page={page}
                    pageSize={pageSize}
                    count={pagination.count}
                    onPageChange={(nextPage) => { setIsLoading(true); setPage(nextPage); }}
                    onPageSizeChange={(size) => { setIsLoading(true); setPageSize(size); setPage(1); }}
                />
            )}
        </div>
    );
}

export default AdminCoupons;
