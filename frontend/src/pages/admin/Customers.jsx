import { useEffect, useState } from 'react';
import api from '../../services/api';
import Pagination from '../../components/Pagination';
import { useNotifications } from '../../context/NotificationContext';
import { useDebounce } from '../../hooks/useDebounce';
import { downloadCsv, fetchAllPages } from '../../utils/csvExport';

function asList(responseData) {
    return Array.isArray(responseData) ? responseData : responseData?.results || [];
}

function AdminCustomers() {
    const { confirm } = useNotifications();
    const [customers, setCustomers] = useState([]);
    const [errorMessage, setErrorMessage] = useState('');
    const [notice, setNotice] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [isExporting, setIsExporting] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [accountType, setAccountType] = useState('customer');
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(12);
    const [pagination, setPagination] = useState({ count: 0 });
    const [refreshKey, setRefreshKey] = useState(0);

    const debouncedSearch = useDebounce(searchTerm, 400);

    useEffect(() => {
        let isCurrentRequest = true;

        api.get('accounts/admin/customers/', {
            params: {
                search: debouncedSearch.trim(),
                status: statusFilter,
                type: accountType,
                page,
                page_size: pageSize
            }
        })
            .then((data) => {
                if (isCurrentRequest) {
                    setCustomers(asList(data.data));
                    setPagination({ count: data.data?.count ?? asList(data.data).length });
                    setErrorMessage('');
                }
            })
            .catch(() => {
                if (isCurrentRequest) setErrorMessage('We couldn’t load customers.');
            })
            .finally(() => {
                if (isCurrentRequest) setIsLoading(false);
            });

        return () => { isCurrentRequest = false; };
    }, [debouncedSearch, statusFilter, accountType, page, pageSize, refreshKey]);

    async function toggleBlock(user) {
        const action = user.is_active ? 'block' : 'unblock';
        const accountLabel = accountType === 'admin' ? 'admin' : 'customer';
        const shouldContinue = await confirm({
            title: `${user.is_active ? 'Block' : 'Unblock'} ${accountLabel}?`,
            message: `Are you sure you want to ${action} ${user.username}?`,
            confirmLabel: user.is_active ? `Block ${accountLabel}` : `Unblock ${accountLabel}`,
            danger: user.is_active
        });
        if (!shouldContinue) return;

        try {
            await api.post(`accounts/admin/customers/${user.id}/toggle_block/`);
            setIsLoading(true);
            setRefreshKey((current) => current + 1);
            setNotice(`${accountLabel.charAt(0).toUpperCase() + accountLabel.slice(1)} ${user.username} ${user.is_active ? 'has been blocked.' : 'has been unblocked.'}`);
            setErrorMessage('');
        } catch {
            setErrorMessage(`We couldn’t update this ${accountLabel}’s status.`);
            setNotice('');
        }
    }

    async function exportCustomers() {
        setIsExporting(true);
        setErrorMessage('');
        try {
            const rows = await fetchAllPages(
                async (params) => {
                    const response = await api.get('accounts/admin/customers/', {
                        params: {
                            ...params,
                            search: debouncedSearch.trim(),
                            status: statusFilter,
                            type: accountType,
                        },
                    });
                    return response.data;
                },
            );
            downloadCsv(`${accountType}-report`, rows, [
                { header: 'Account ID', value: (user) => user.id },
                { header: 'Username', value: (user) => user.username },
                { header: 'Email', value: (user) => user.email },
                { header: 'Phone', value: (user) => user.phone },
                { header: 'Account type', value: (user) => user.role },
                { header: 'Status', value: (user) => user.is_active ? 'Active' : 'Blocked' },
                { header: 'Email verified', value: (user) => user.is_email_verified ? 'Yes' : 'No' },
                { header: 'Joined at', value: (user) => user.created_at },
            ]);
        } catch {
            setErrorMessage(`We couldn’t download the ${accountType} report.`);
        } finally {
            setIsExporting(false);
        }
    }

    return (
        <div className="admin-page">
            <div className="admin-page-heading">
                <div>
                    <h2>{accountType === 'admin' ? 'Administrators' : 'Customers'}</h2>
                    <p>View {accountType === 'admin' ? 'administrator' : 'customer'} accounts and manage access.</p>
                </div>
                <div className="admin-header-actions">
                    <button
                        type="button"
                        className="admin-secondary-button"
                        onClick={exportCustomers}
                        disabled={isLoading || isExporting || pagination.count === 0}
                    >
                        {isExporting ? 'Preparing CSV…' : 'Download CSV'}
                    </button>
                </div>
            </div>

            {notice && <p className="admin-notice" role="status">{notice}</p>}
            {errorMessage && <p className="admin-error" role="alert">{errorMessage}</p>}

            <div className="admin-inventory-filters">
                <label className="admin-filter-search">
                    Search customers
                    <input
                        type="search"
                        placeholder="Username, email, or phone"
                        value={searchTerm}
                        onChange={(e) => { setIsLoading(true); setSearchTerm(e.target.value); setPage(1); }}
                    />
                </label>
                <label>
                    Account type
                    <select
                        value={accountType}
                        onChange={(event) => {
                            setIsLoading(true);
                            setAccountType(event.target.value);
                            setPage(1);
                        }}
                    >
                        <option value="customer">Customers</option>
                        <option value="admin">Administrators</option>
                    </select>
                </label>
                <label>
                    Status
                    <select
                        value={statusFilter}
                        onChange={(event) => {
                            setIsLoading(true);
                            setStatusFilter(event.target.value);
                            setPage(1);
                        }}
                    >
                        <option value="">All customers</option>
                        <option value="active">Active</option>
                        <option value="blocked">Blocked</option>
                    </select>
                </label>
                {statusFilter && (
                    <button
                        type="button"
                        className="admin-clear-filters"
                        onClick={() => {
                            setIsLoading(true);
                            setStatusFilter('');
                            setPage(1);
                        }}
                    >
                        Clear filters
                    </button>
                )}
            </div>

            <div className="admin-table-card">
                <table>
                    <thead>
                        <tr>
                            <th>Customer</th>
                            <th>Contact details</th>
                            <th>Joined</th>
                            <th>Status</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {customers.map((user) => (
                            <tr key={user.id}>
                                <td>
                                    <strong>{user.username}</strong>
                                </td>
                                <td>
                                    <div>{user.email}</div>
                                    <small>{user.phone || 'No phone number'}</small>
                                </td>
                                <td>{new Date(user.created_at).toLocaleDateString()}</td>
                                <td>
                                    <span className={user.is_active ? 'admin-status active' : 'admin-status'}>
                                        {user.is_active ? 'Active' : 'Blocked'}
                                    </span>
                                </td>
                                <td className="admin-table-actions">
                                    <button
                                        type="button"
                                        className={user.is_active ? 'admin-delete-button' : ''}
                                        onClick={() => toggleBlock(user)}
                                    >
                                        {user.is_active ? 'Block' : 'Unblock'}
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {isLoading && <p className="admin-empty">Loading customers…</p>}
                {!isLoading && !customers.length && <p className="admin-empty">No customers found.</p>}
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

export default AdminCustomers;
