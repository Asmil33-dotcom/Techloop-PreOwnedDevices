import { useEffect, useState } from 'react';
import api from '../../services/api';
import { useNotifications } from '../../context/NotificationContext';
import { useDebounce } from '../../hooks/useDebounce';
import Pagination from '../../components/Pagination';
import './ContactMessages.css';

const statusLabels = {
    new: 'New',
    in_progress: 'In progress',
    resolved: 'Resolved',
    archived: 'Archived',
};

function asList(data) {
    return Array.isArray(data) ? data : data?.results || [];
}

function formatDate(value) {
    return value
        ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
        : '—';
}

export default function AdminContactMessages() {
    const { notify } = useNotifications();
    const [messages, setMessages] = useState([]);
    const [selected, setSelected] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('');
    const [category, setCategory] = useState('');
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(12);
    const [count, setCount] = useState(0);
    const debouncedSearch = useDebounce(search, 400);

    useEffect(() => {
        let current = true;
        setLoading(true);
        api.get('contact-messages/', {
            params: {
                search: debouncedSearch.trim(),
                status,
                category,
                page,
                page_size: pageSize,
            },
        })
            .then((response) => {
                if (!current) return;
                const list = asList(response.data);
                setMessages(list);
                setCount(response.data?.count ?? list.length);
                setError('');
            })
            .catch(() => {
                if (current) setError('We couldn’t load contact messages.');
            })
            .finally(() => {
                if (current) setLoading(false);
            });

        return () => { current = false; };
    }, [debouncedSearch, status, category, page, pageSize]);

    async function saveMessage(event) {
        event.preventDefault();
        if (!selected) return;

        try {
            const response = await api.patch(`contact-messages/${selected.id}/`, {
                status: selected.status,
                admin_notes: selected.admin_notes,
            });
            setMessages((current) => current.map((item) => item.id === response.data.id ? response.data : item));
            setSelected(response.data);
            notify('Contact message updated.');
        } catch {
            notify('We couldn’t update this message.', 'error');
        }
    }

    return (
        <div className="admin-contact-page">
            <div className="admin-page-heading">
                <div>
                    <h2>Contact messages</h2>
                    <p>Review customer inquiries and track their support status.</p>
                </div>
            </div>

            {error && <p className="admin-error" role="alert">{error}</p>}

            <div className="admin-inventory-filters contact-admin-filters">
                <label className="admin-filter-search">
                    Search messages
                    <input
                        type="search"
                        placeholder="Name, email, subject, or order"
                        value={search}
                        onChange={(event) => { setSearch(event.target.value); setPage(1); }}
                    />
                </label>
                <label>
                    Status
                    <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
                        <option value="">All statuses</option>
                        <option value="new">New</option>
                        <option value="in_progress">In progress</option>
                        <option value="resolved">Resolved</option>
                        <option value="archived">Archived</option>
                    </select>
                </label>
                <label>
                    Topic
                    <select value={category} onChange={(event) => { setCategory(event.target.value); setPage(1); }}>
                        <option value="">All topics</option>
                        <option value="order">Order or delivery</option>
                        <option value="product">Product question</option>
                        <option value="payment">Payment or refund</option>
                        <option value="return">Return or exchange</option>
                        <option value="account">Account support</option>
                        <option value="other">Other</option>
                    </select>
                </label>
            </div>

            <div className="admin-card contact-admin-card">
                {loading ? (
                    <p>Loading messages…</p>
                ) : messages.length === 0 ? (
                    <p className="admin-empty">No contact messages found.</p>
                ) : (
                    <div className="admin-table-wrapper">
                        <table className="admin-table">
                            <thead>
                                <tr>
                                    <th>Customer</th>
                                    <th>Topic</th>
                                    <th>Subject</th>
                                    <th>Status</th>
                                    <th>Received</th>
                                    <th>Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {messages.map((message) => (
                                    <tr key={message.id}>
                                        <td>
                                            <strong>{message.name}</strong>
                                            <small>{message.email}</small>
                                        </td>
                                        <td>{message.category.replace(/_/g, ' ')}</td>
                                        <td className="contact-admin-subject" title={message.subject}>{message.subject}</td>
                                        <td>
                                            <span className={`contact-status status-${message.status}`}>
                                                {statusLabels[message.status] || message.status}
                                            </span>
                                        </td>
                                        <td>{formatDate(message.created_at)}</td>
                                        <td>
                                            <button type="button" className="admin-edit-button" onClick={() => setSelected(message)}>
                                                View
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                {count > 0 && (
                    <Pagination
                        page={page}
                        pageSize={pageSize}
                        count={count}
                        onPageChange={setPage}
                        onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
                    />
                )}
            </div>

            {selected && (
                <div className="contact-admin-modal-backdrop" onMouseDown={(event) => {
                    if (event.target === event.currentTarget) setSelected(null);
                }}>
                    <section className="contact-admin-modal" role="dialog" aria-modal="true" aria-labelledby="contact-message-title">
                        <button type="button" className="contact-admin-modal-close" onClick={() => setSelected(null)} aria-label="Close">×</button>
                        <h2 id="contact-message-title">{selected.subject}</h2>
                        <p className="contact-admin-modal-meta">
                            From <strong>{selected.name}</strong> · {selected.email}
                            {selected.phone && <> · {selected.phone}</>}
                        </p>
                        {selected.order_number && (
                            <p className="contact-admin-order">Order: <strong>{selected.order_number}</strong></p>
                        )}
                        <div className="contact-admin-message">{selected.message}</div>

                        <form className="contact-admin-form" onSubmit={saveMessage}>
                            <label>
                                Status
                                <select
                                    value={selected.status}
                                    onChange={(event) => setSelected((current) => ({ ...current, status: event.target.value }))}
                                >
                                    <option value="new">New</option>
                                    <option value="in_progress">In progress</option>
                                    <option value="resolved">Resolved</option>
                                    <option value="archived">Archived</option>
                                </select>
                            </label>
                            <label>
                                Internal admin notes
                                <textarea
                                    value={selected.admin_notes || ''}
                                    onChange={(event) => setSelected((current) => ({ ...current, admin_notes: event.target.value }))}
                                    rows="4"
                                    placeholder="Add private notes for the admin team..."
                                />
                            </label>
                            <div className="contact-admin-modal-actions">
                                <button type="button" className="admin-cancel-link" onClick={() => setSelected(null)}>Close</button>
                                <button type="submit" className="admin-primary-button">Save changes</button>
                            </div>
                        </form>
                    </section>
                </div>
            )}
        </div>
    );
}
