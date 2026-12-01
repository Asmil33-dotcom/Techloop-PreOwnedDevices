import { useEffect, useState } from 'react';
import api from '../../services/api';
import { useNotifications } from '../../context/NotificationContext';
import Pagination from '../../components/Pagination';
import './AdminFAQs.css';

const emptyFaq = {
    category: 'General',
    question: '',
    answer: '',
    is_active: true,
    display_order: 0,
};

function asList(data) {
    return Array.isArray(data) ? data : data?.results || [];
}

export default function AdminFAQs() {
    const { notify, confirm } = useNotifications();
    const [faqs, setFaqs] = useState([]);
    const [faq, setFaq] = useState(emptyFaq);
    const [editingId, setEditingId] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(12);
    const [count, setCount] = useState(0);

    async function loadFaqs() {
        setLoading(true);
        try {
            const response = await api.get('faqs/', {
                params: { page, page_size: pageSize },
            });
            const list = asList(response.data);
            setFaqs(list);
            setCount(response.data?.count ?? list.length);
            setError('');
        } catch {
            setError('We couldn’t load FAQs.');
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        loadFaqs();
    }, [page, pageSize]);

    function startEdit(item) {
        setEditingId(item.id);
        setFaq({
            category: item.category,
            question: item.question,
            answer: item.answer,
            is_active: item.is_active,
            display_order: item.display_order,
        });
        setError('');
    }

    function resetForm() {
        setEditingId(null);
        setFaq(emptyFaq);
        setError('');
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (!faq.question.trim() || !faq.answer.trim()) {
            setError('Please enter both a question and an answer.');
            return;
        }

        setSaving(true);
        try {
            const payload = {
                ...faq,
                category: faq.category.trim() || 'General',
                question: faq.question.trim(),
                answer: faq.answer.trim(),
                display_order: Number(faq.display_order) || 0,
            };
            if (editingId) {
                await api.patch(`faqs/${editingId}/`, payload);
                notify('FAQ updated.');
            } else {
                await api.post('faqs/', payload);
                notify('FAQ added.');
            }
            resetForm();
            await loadFaqs();
        } catch (requestError) {
            const data = requestError.response?.data;
            setError(
                data && typeof data === 'object'
                    ? Object.values(data).flat().join(' ')
                    : 'We couldn’t save this FAQ.'
            );
        } finally {
            setSaving(false);
        }
    }

    async function toggleActive(item) {
        try {
            const response = await api.patch(`faqs/${item.id}/`, { is_active: !item.is_active });
            setFaqs((current) => current.map((entry) => entry.id === item.id ? response.data : entry));
            notify(response.data.is_active ? 'FAQ published.' : 'FAQ hidden.');
        } catch {
            notify('We couldn’t update this FAQ.', 'error');
        }
    }

    async function deleteFaq(item) {
        const accepted = await confirm({
            title: 'Delete FAQ?',
            message: `Delete “${item.question}”? This cannot be undone.`,
            confirmLabel: 'Delete FAQ',
            danger: true,
        });
        if (!accepted) return;

        try {
            await api.delete(`faqs/${item.id}/`);
            const nextCount = Math.max(0, count - 1);
            setCount(nextCount);
            setFaqs((current) => current.filter((entry) => entry.id !== item.id));
            if (faqs.length === 1 && page > 1) setPage(page - 1);
            if (editingId === item.id) resetForm();
            notify('FAQ deleted.');
        } catch {
            notify('We couldn’t delete this FAQ.', 'error');
        }
    }

    return (
        <div className="admin-faq-page">
            <div className="admin-page-heading">
                <div>
                    <h2>FAQs</h2>
                    <p>Add and manage questions shown on the public FAQ page.</p>
                </div>
            </div>

            {error && <p className="admin-error" role="alert">{error}</p>}

            <div className="admin-faq-layout">
                <form className="admin-card admin-faq-form" onSubmit={handleSubmit}>
                    <div className="admin-card-heading">
                        <div>
                            <h2>{editingId ? 'Edit FAQ' : 'Add FAQ'}</h2>
                            <p>{editingId ? 'Update this customer question.' : 'Create a new customer question.'}</p>
                        </div>
                    </div>

                    <div className="admin-form-grid">
                        <label>
                            Category
                            <input
                                value={faq.category}
                                onChange={(event) => setFaq((current) => ({ ...current, category: event.target.value }))}
                                placeholder="e.g. Products"
                            />
                        </label>
                        <label>
                            Display order
                            <input
                                type="number"
                                min="0"
                                value={faq.display_order}
                                onChange={(event) => setFaq((current) => ({ ...current, display_order: event.target.value }))}
                            />
                        </label>
                        <label className="admin-form-full">
                            Question
                            <input
                                value={faq.question}
                                onChange={(event) => setFaq((current) => ({ ...current, question: event.target.value }))}
                                placeholder="What would customers ask?"
                            />
                        </label>
                        <label className="admin-form-full">
                            Answer
                            <textarea
                                rows="5"
                                value={faq.answer}
                                onChange={(event) => setFaq((current) => ({ ...current, answer: event.target.value }))}
                                placeholder="Write a clear, helpful answer..."
                            />
                        </label>
                        <label className="admin-checkbox-label">
                            <input
                                type="checkbox"
                                checked={faq.is_active}
                                onChange={(event) => setFaq((current) => ({ ...current, is_active: event.target.checked }))}
                            />
                            Published on FAQ page
                        </label>
                    </div>

                    <div className="admin-faq-actions">
                        {editingId && (
                            <button type="button" className="admin-cancel-link" onClick={resetForm}>Cancel</button>
                        )}
                        <button type="submit" className="admin-primary-button" disabled={saving}>
                            {saving ? 'Saving…' : editingId ? 'Save changes' : 'Add FAQ'}
                        </button>
                    </div>
                </form>

                <div className="admin-card admin-faq-list-card">
                    <div className="admin-card-heading">
                        <div>
                            <h2>All FAQs</h2>
                            <p>{count} total question{count === 1 ? '' : 's'}</p>
                        </div>
                    </div>

                    {loading ? (
                        <p>Loading FAQs…</p>
                    ) : faqs.length === 0 ? (
                        <p className="admin-empty">No FAQs yet.</p>
                    ) : (
                        <div className="admin-faq-list">
                            {faqs.map((item) => (
                                <article className="admin-faq-item" key={item.id}>
                                    <div className="admin-faq-item-heading">
                                        <span className={item.is_active ? 'faq-published' : 'faq-hidden'}>
                                            {item.is_active ? 'Published' : 'Hidden'}
                                        </span>
                                        <small>{item.category}</small>
                                    </div>
                                    <h3>{item.question}</h3>
                                    <p>{item.answer}</p>
                                    <div className="admin-faq-item-actions">
                                        <button type="button" onClick={() => startEdit(item)}>Edit</button>
                                        <button type="button" onClick={() => toggleActive(item)}>
                                            {item.is_active ? 'Hide' : 'Publish'}
                                        </button>
                                        <button type="button" className="admin-faq-delete" onClick={() => deleteFaq(item)}>Delete</button>
                                    </div>
                                </article>
                            ))}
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
            </div>
        </div>
    );
}
