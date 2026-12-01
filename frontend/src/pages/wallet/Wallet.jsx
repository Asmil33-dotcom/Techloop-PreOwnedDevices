import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useNotifications } from '../../context/NotificationContext';
import {
    createWalletDeposit,
    getWallet,
    getWalletTransactions,
    verifyWalletDeposit,
} from '../../services/walletService';
import Pagination from '../../components/Pagination';
import './Wallet.css';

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

function Wallet() {
    const { notify } = useNotifications();
    const [wallet, setWallet] = useState(null);
    const [transactions, setTransactions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [typeFilter, setTypeFilter] = useState('all');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);
    const [depositOpen, setDepositOpen] = useState(false);
    const [depositAmount, setDepositAmount] = useState('');
    const [depositing, setDepositing] = useState(false);

    useEffect(() => {
        let active = true;
        async function loadWallet() {
            setLoading(true);
            setError('');
            try {
                const [walletData, transactionData] = await Promise.all([
                    getWallet(),
                    getWalletTransactions({
                        transaction_type: typeFilter === 'all' ? '' : typeFilter,
                        date_from: dateFrom,
                        date_to: dateTo,
                    }),
                ]);
                if (!active) return;
                setWallet(walletData);
                setTransactions(transactionData);
            } catch (loadError) {
                if (active) setError(loadError.response?.data?.detail || 'We couldn’t load your wallet.');
            } finally {
                if (active) setLoading(false);
            }
        }
        loadWallet();
        return () => { active = false; };
    }, [typeFilter, dateFrom, dateTo]);

    const paginatedTransactions = useMemo(() => {
        const start = (page - 1) * pageSize;
        return transactions.slice(start, start + pageSize);
    }, [transactions, page, pageSize]);

    async function handleDeposit(event) {
        event.preventDefault();
        const amount = Number(depositAmount);
        if (!Number.isFinite(amount) || amount < 1) {
            setError('Minimum wallet deposit is ₹1.');
            return;
        }
        if (amount > 200000) {
            setError('Maximum wallet deposit is ₹2,00,000.');
            return;
        }

        setDepositing(true);
        setError('');
        try {
            const deposit = await createWalletDeposit(amount);
            const loaded = await loadRazorpayScript();
            if (!loaded) {
                setError('Could not load Razorpay. Please try again.');
                return;
            }

            const razorpay = new window.Razorpay({
                key: deposit.key_id,
                amount: deposit.amount,
                currency: deposit.currency,
                name: 'TechLoop',
                description: 'Wallet deposit',
                order_id: deposit.order_id,
                handler: async (response) => {
                    try {
                        const updatedWallet = await verifyWalletDeposit({
                            razorpay_order_id: response.razorpay_order_id,
                            razorpay_payment_id: response.razorpay_payment_id,
                            razorpay_signature: response.razorpay_signature,
                        });
                        setWallet(updatedWallet);
                        setDepositOpen(false);
                        setDepositAmount('');
                        notify('Wallet deposit completed successfully.', 'success');
                        const refreshedTransactions = await getWalletTransactions({
                            transaction_type: '',
                            date_from: '',
                            date_to: '',
                        });
                        setTransactions(refreshedTransactions);
                    } catch (verificationError) {
                        setError(verificationError.response?.data?.detail || 'Wallet deposit verification failed.');
                    } finally {
                        setDepositing(false);
                    }
                },
                modal: {
                    ondismiss: () => setDepositing(false),
                },
            });
            razorpay.on('payment.failed', () => {
                setError('Wallet deposit payment failed.');
                setDepositing(false);
            });
            razorpay.open();
        } catch (depositError) {
            setError(depositError.response?.data?.detail || 'Could not start the wallet deposit.');
        } finally {
            if (!depositing) setDepositing(false);
        }
    }

    if (loading && !wallet) {
        return <main className="wallet-page"><p className="wallet-status">Loading wallet…</p></main>;
    }

    return (
        <main className="wallet-page">
            <header className="wallet-heading">
                <div>
                    <p className="wallet-kicker">MY ACCOUNT</p>
                    <h1>My Wallet</h1>
                    <p>View your balance, refunds, purchases, and adjustments.</p>
                </div>
                <div className="wallet-heading-actions">
                    <button type="button" className="wallet-deposit-button" onClick={() => setDepositOpen(true)}>
                        Deposit money
                    </button>
                    <Link to="/orders" className="wallet-orders-link">View orders</Link>
                </div>
            </header>

            {error && <p className="wallet-error" role="alert">{error}</p>}

            <section className="wallet-summary" aria-label="Wallet summary">
                <article className="wallet-balance-card">
                    <span>Available balance</span>
                    <strong>{formatPrice(wallet?.available_balance)}</strong>
                </article>
                <article>
                    <span>Total refunds</span>
                    <strong>{formatPrice(wallet?.total_refunds)}</strong>
                </article>
                <article>
                    <span>Total credits</span>
                    <strong>{formatPrice(wallet?.total_credits)}</strong>
                </article>
                <article>
                    <span>Total debits</span>
                    <strong>{formatPrice(wallet?.total_debits)}</strong>
                </article>
            </section>

            <section className="wallet-history" aria-label="Wallet transaction history">
                <div className="wallet-history-heading">
                    <div>
                        <h2>Transaction history</h2>
                        <p>{transactions.length} {transactions.length === 1 ? 'transaction' : 'transactions'}</p>
                    </div>
                    <div className="wallet-filters">
                        <label>
                            Type
                            <select value={typeFilter} onChange={(event) => { setTypeFilter(event.target.value); setPage(1); }}>
                                <option value="all">All transactions</option>
                                <option value="credit">Credit</option>
                                <option value="debit">Debit</option>
                                <option value="refund">Refund</option>
                                <option value="purchase">Purchase</option>
                                <option value="manual_adjustment">Manual adjustment</option>
                            </select>
                        </label>
                        <label>
                            From
                            <input type="date" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setPage(1); }} />
                        </label>
                        <label>
                            To
                            <input type="date" value={dateTo} onChange={(event) => { setDateTo(event.target.value); setPage(1); }} />
                        </label>
                    </div>
                </div>

                {paginatedTransactions.length === 0 ? (
                    <p className="wallet-empty">No wallet transactions found.</p>
                ) : (
                    <div className="wallet-transaction-list">
                        {paginatedTransactions.map((transaction) => {
                            const debit = ['debit', 'purchase'].includes(transaction.transaction_type);
                            return (
                                <article className="wallet-transaction" key={transaction.id}>
                                    <span className={`wallet-direction ${debit ? 'debit' : 'credit'}`}>
                                        {debit ? '−' : '+'}
                                    </span>
                                    <div className="wallet-transaction-description">
                                        <strong>{transaction.description}</strong>
                                        <span>{formatLabel(transaction.transaction_type)} · {formatDate(transaction.created_at)}</span>
                                    </div>
                                    <strong className={debit ? 'amount-debit' : 'amount-credit'}>
                                        {debit ? '−' : '+'}{formatPrice(transaction.amount)}
                                    </strong>
                                </article>
                            );
                        })}
                    </div>
                )}

                {transactions.length > 0 && (
                    <Pagination
                        page={page}
                        pageSize={pageSize}
                        count={transactions.length}
                        onPageChange={setPage}
                        onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
                    />
                )}
            </section>

            {depositOpen && (
                <div className="wallet-deposit-backdrop" role="presentation" onMouseDown={(event) => {
                    if (event.target === event.currentTarget && !depositing) setDepositOpen(false);
                }}>
                    <div className="wallet-deposit-modal" role="dialog" aria-modal="true" aria-labelledby="deposit-title">
                        <div className="wallet-deposit-header">
                            <div>
                                <p>ADD MONEY</p>
                                <h2 id="deposit-title">Deposit to wallet</h2>
                            </div>
                            <button
                                type="button"
                                className="wallet-deposit-close"
                                aria-label="Close deposit dialog"
                                disabled={depositing}
                                onClick={() => setDepositOpen(false)}
                            >
                                ×
                            </button>
                        </div>

                        <form onSubmit={handleDeposit}>
                            <label className="wallet-deposit-input">
                                Deposit amount
                                <div>
                                    <span>₹</span>
                                    <input
                                        type="number"
                                        min="1"
                                        max="200000"
                                        step="0.01"
                                        required
                                        value={depositAmount}
                                        onChange={(event) => setDepositAmount(event.target.value)}
                                        placeholder="0.00"
                                    />
                                </div>
                            </label>

                            <div className="wallet-deposit-presets" aria-label="Quick deposit amounts">
                                {[500, 1000, 2000, 5000].map((amount) => (
                                    <button
                                        type="button"
                                        key={amount}
                                        onClick={() => setDepositAmount(String(amount))}
                                    >
                                        +₹{amount.toLocaleString('en-IN')}
                                    </button>
                                ))}
                            </div>

                            <p className="wallet-deposit-note">Secure payment is handled by Razorpay. Your wallet updates only after payment verification.</p>

                            <button type="submit" className="wallet-deposit-submit" disabled={depositing}>
                                {depositing ? 'Opening secure payment…' : `Deposit ${depositAmount ? formatPrice(depositAmount) : 'money'}`}
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </main>
    );
}

export default Wallet;
