import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNotifications } from '../../context/NotificationContext';
import { adjustAdminWallet, getAdminWallets } from '../../services/walletService';
import { downloadCsv } from '../../utils/csvExport';
import './Wallets.css';

function formatPrice(value) {
    return `₹${Number(value || 0).toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
}

function formatDate(value) {
    return value
        ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
        : '—';
}

function formatLabel(value) {
    return String(value || '').replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function AdminWallets() {
    const { confirm, notify } = useNotifications();
    const [wallets, setWallets] = useState([]);
    const [outstandingBalance, setOutstandingBalance] = useState(0);
    const [search, setSearch] = useState('');
    const [balanceStatus, setBalanceStatus] = useState('all');
    const [typeFilter, setTypeFilter] = useState('all');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [selectedWallet, setSelectedWallet] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [adjustment, setAdjustment] = useState({ action: 'credit', amount: '', reason: '' });
    const [submitting, setSubmitting] = useState(false);

    const loadWallets = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const data = await getAdminWallets({ search, balance_status: balanceStatus });
            setWallets(data.wallets || []);
            setOutstandingBalance(data.outstanding_balance || 0);
            setSelectedWallet((current) => (
                current
                    ? (data.wallets || []).find((wallet) => wallet.id === current.id) || null
                    : null
            ));
        } catch (loadError) {
            setError(loadError.response?.data?.detail || 'We couldn’t load customer wallets.');
        } finally {
            setLoading(false);
        }
    }, [search, balanceStatus]);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            loadWallets();
        }, 350);
        return () => window.clearTimeout(timer);
    }, [loadWallets]);

    const visibleTransactions = useMemo(() => {
        if (!selectedWallet) return [];
        return (selectedWallet.transactions || []).filter((transaction) => {
            const typeMatches = typeFilter === 'all' || transaction.transaction_type === typeFilter;
            const date = transaction.created_at?.slice(0, 10);
            const fromMatches = !dateFrom || date >= dateFrom;
            const toMatches = !dateTo || date <= dateTo;
            return typeMatches && fromMatches && toMatches;
        });
    }, [selectedWallet, typeFilter, dateFrom, dateTo]);

    function exportWallets() {
        downloadCsv('wallets-report', wallets, [
            { header: 'Wallet ID', value: (wallet) => wallet.id },
            { header: 'Customer', value: (wallet) => wallet.customer_name },
            { header: 'Email', value: (wallet) => wallet.customer_email },
            { header: 'Phone', value: (wallet) => wallet.customer_phone },
            { header: 'Available balance', value: (wallet) => wallet.available_balance },
            { header: 'Total credits', value: (wallet) => wallet.total_credits },
            { header: 'Total debits', value: (wallet) => wallet.total_debits },
            { header: 'Total refunds', value: (wallet) => wallet.total_refunds },
        ]);
    }

    function exportTransactions() {
        if (!selectedWallet) return;
        downloadCsv(`wallet-${selectedWallet.id}-transactions`, visibleTransactions, [
            { header: 'Transaction ID', value: (transaction) => transaction.id },
            { header: 'Date', value: (transaction) => transaction.created_at },
            { header: 'Type', value: (transaction) => transaction.transaction_type },
            { header: 'Status', value: (transaction) => transaction.status },
            { header: 'Amount', value: (transaction) => transaction.amount },
            { header: 'Description', value: (transaction) => transaction.description },
            { header: 'Reference type', value: (transaction) => transaction.reference_type },
            { header: 'Reference ID', value: (transaction) => transaction.reference_id },
        ]);
    }

    async function submitAdjustment(event) {
        event.preventDefault();
        if (!selectedWallet) return;
        if (!adjustment.reason.trim()) {
            notify('A reason is required for every wallet adjustment.', 'error');
            return;
        }

        const approved = await confirm({
            title: `${adjustment.action === 'credit' ? 'Credit' : 'Debit'} wallet?`,
            message: `${adjustment.action === 'credit' ? 'Add' : 'Remove'} ${formatPrice(adjustment.amount)} ${adjustment.action === 'credit' ? 'to' : 'from'} ${selectedWallet.customer_name || selectedWallet.customer_email}?`,
            confirmLabel: adjustment.action === 'credit' ? 'Confirm credit' : 'Confirm debit',
            danger: adjustment.action === 'debit',
        });
        if (!approved) return;

        setSubmitting(true);
        try {
            await adjustAdminWallet(selectedWallet.id, adjustment);
            notify('Wallet adjustment completed.', 'success');
            setAdjustment({ action: 'credit', amount: '', reason: '' });
            await loadWallets();
            setSelectedWallet((current) => current
                ? { ...current, transactions: [ ...current.transactions ] }
                : current);
            const refreshed = await getAdminWallets({ search, balance_status: balanceStatus });
            const refreshedWallet = (refreshed.wallets || []).find((wallet) => wallet.id === selectedWallet.id);
            if (refreshedWallet) setSelectedWallet(refreshedWallet);
        } catch (adjustError) {
            notify(adjustError.response?.data?.detail || 'We couldn’t adjust this wallet.', 'error');
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <div className="admin-page admin-wallet-page">
            <div className="admin-page-heading">
                <div>
                    <h2>Customer Wallets</h2>
                    <p>Review balances, transaction history, and manual adjustments.</p>
                </div>
                <div className="admin-header-actions">
                    <button
                        type="button"
                        className="admin-secondary-button"
                        onClick={exportWallets}
                        disabled={loading || wallets.length === 0}
                    >
                        Download wallets CSV
                    </button>
                </div>
            </div>

            {error && <p className="admin-error" role="alert">{error}</p>}

            <section className="admin-wallet-summary">
                <article>
                    <span>Total customer wallets</span>
                    <strong>{wallets.length}</strong>
                </article>
                <article>
                    <span>Outstanding balance</span>
                    <strong>{formatPrice(outstandingBalance)}</strong>
                </article>
            </section>

            <section className="admin-wallet-layout">
                <div className="admin-wallet-list-card">
                    <div className="admin-wallet-list-filters">
                        <label className="admin-wallet-search">
                            Search customers
                            <input
                                type="search"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                placeholder="Name, email, or phone"
                            />
                        </label>
                        <label className="admin-wallet-status-filter">
                            Wallet status
                            <select
                                value={balanceStatus}
                                onChange={(event) => setBalanceStatus(event.target.value)}
                            >
                                <option value="all">All wallets</option>
                                <option value="active">Active wallets</option>
                                <option value="zero">Zero balance</option>
                            </select>
                        </label>
                    </div>

                    {loading ? (
                        <p className="admin-empty">Loading wallets…</p>
                    ) : wallets.length === 0 ? (
                        <p className="admin-empty">No customer wallets found.</p>
                    ) : (
                        <div className="admin-wallet-list">
                            {wallets.map((wallet) => (
                                <button
                                    type="button"
                                    key={wallet.id}
                                    className={selectedWallet?.id === wallet.id ? 'wallet-row active' : 'wallet-row'}
                                    onClick={() => setSelectedWallet(wallet)}
                                >
                                    <span>
                                        <strong>{wallet.customer_name}</strong>
                                        <small>{wallet.customer_email}</small>
                                    </span>
                                    <strong>{formatPrice(wallet.available_balance)}</strong>
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <div className="admin-wallet-detail-card">
                    {!selectedWallet ? (
                        <p className="admin-empty">Select a customer wallet to view details and adjustments.</p>
                    ) : (
                        <>
                            <header className="admin-wallet-detail-heading">
                                <div>
                                    <p>Customer wallet</p>
                                    <h3>{selectedWallet.customer_name}</h3>
                                    <span>{selectedWallet.customer_email}</span>
                                </div>
                                <strong>{formatPrice(selectedWallet.available_balance)}</strong>
                            </header>

                            <form className="admin-wallet-adjustment" onSubmit={submitAdjustment}>
                                <h4>Manual adjustment</h4>
                                <div className="admin-wallet-adjustment-fields">
                                    <label>
                                        Action
                                        <select
                                            value={adjustment.action}
                                            onChange={(event) => setAdjustment((current) => ({ ...current, action: event.target.value }))}
                                        >
                                            <option value="credit">Credit wallet</option>
                                            <option value="debit">Debit wallet</option>
                                        </select>
                                    </label>
                                    <label>
                                        Amount
                                        <input
                                            type="number"
                                            min="0.01"
                                            step="0.01"
                                            required
                                            value={adjustment.amount}
                                            onChange={(event) => setAdjustment((current) => ({ ...current, amount: event.target.value }))}
                                        />
                                    </label>
                                    <label className="admin-wallet-reason">
                                        Mandatory reason
                                        <input
                                            type="text"
                                            required
                                            maxLength="255"
                                            value={adjustment.reason}
                                            onChange={(event) => setAdjustment((current) => ({ ...current, reason: event.target.value }))}
                                            placeholder="Explain this adjustment"
                                        />
                                    </label>
                                </div>
                                <button type="submit" disabled={submitting} className={adjustment.action === 'debit' ? 'wallet-debit-button' : 'wallet-credit-button'}>
                                    {submitting ? 'Saving…' : adjustment.action === 'credit' ? 'Credit wallet' : 'Debit wallet'}
                                </button>
                            </form>

                            <section className="admin-wallet-transactions">
                                <div className="admin-wallet-filter-row">
                                    <h4>Transaction history</h4>
                                    <button
                                        type="button"
                                        className="admin-secondary-button"
                                        onClick={exportTransactions}
                                        disabled={visibleTransactions.length === 0}
                                    >
                                        Download transactions CSV
                                    </button>
                                    <label>
                                        Type
                                        <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
                                            <option value="all">All</option>
                                            <option value="credit">Credit</option>
                                            <option value="debit">Debit</option>
                                            <option value="refund">Refund</option>
                                            <option value="purchase">Purchase</option>
                                            <option value="manual_adjustment">Manual adjustment</option>
                                        </select>
                                    </label>
                                    <label>
                                        From
                                        <input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
                                    </label>
                                    <label>
                                        To
                                        <input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
                                    </label>
                                </div>

                                {visibleTransactions.length === 0 ? (
                                    <p className="admin-empty">No matching transactions.</p>
                                ) : (
                                    <div className="admin-wallet-transaction-list">
                                        {visibleTransactions.map((transaction) => (
                                            <article key={transaction.id}>
                                                <div>
                                                    <strong>{transaction.description}</strong>
                                                    <span>{formatLabel(transaction.transaction_type)} · {formatDate(transaction.created_at)}</span>
                                                </div>
                                                <strong>{['debit', 'purchase'].includes(transaction.transaction_type) ? '−' : '+'}{formatPrice(transaction.amount)}</strong>
                                            </article>
                                        ))}
                                    </div>
                                )}
                            </section>
                        </>
                    )}
                </div>
            </section>
        </div>
    );
}

export default AdminWallets;
