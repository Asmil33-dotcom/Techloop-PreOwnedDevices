import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import './FAQ.css';

function asList(data) {
    return Array.isArray(data) ? data : data?.results || [];
}

export default function FAQ() {
    const [faqs, setFaqs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [openId, setOpenId] = useState(null);
    const [search, setSearch] = useState('');
    const [category, setCategory] = useState('All');

    useEffect(() => {
        let active = true;
        api.get('faqs/')
            .then((response) => {
                if (!active) return;
                const list = asList(response.data);
                setFaqs(list);
                if (list.length) setOpenId(list[0].id);
                setError('');
            })
            .catch(() => {
                if (active) setError('We couldn’t load frequently asked questions.');
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => { active = false; };
    }, []);

    const categories = ['All', ...Array.from(new Set(faqs.map((item) => item.category).filter(Boolean)))];
    const visibleFaqs = faqs.filter((item) => {
        const matchesCategory = category === 'All' || item.category === category;
        const term = search.trim().toLowerCase();
        const matchesSearch = !term
            || item.question.toLowerCase().includes(term)
            || item.answer.toLowerCase().includes(term);
        return matchesCategory && matchesSearch;
    });

    return (
        <main className="faq-page">
            <section className="faq-hero">
                <span className="faq-eyebrow">Help center</span>
                <h1>Frequently asked questions</h1>
                <p>Quick answers about shopping, products, payments, delivery, returns, and your TechLoop account.</p>
                <label className="faq-search">
                    <span aria-hidden="true">⌕</span>
                    <input
                        type="search"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder="Search for an answer..."
                        aria-label="Search frequently asked questions"
                    />
                </label>
            </section>

            <section className="faq-content">
                {loading && <p className="faq-status">Loading FAQs…</p>}
                {!loading && error && <p className="faq-status faq-error" role="alert">{error}</p>}

                {!loading && !error && (
                    <>
                        <div className="faq-categories" aria-label="FAQ categories">
                            {categories.map((item) => (
                                <button
                                    type="button"
                                    key={item}
                                    className={item === category ? 'active' : ''}
                                    onClick={() => setCategory(item)}
                                >
                                    {item}
                                </button>
                            ))}
                        </div>

                        {visibleFaqs.length > 0 ? (
                            <div className="faq-list">
                                {visibleFaqs.map((item) => {
                                    const isOpen = openId === item.id;
                                    return (
                                        <article className={`faq-item ${isOpen ? 'open' : ''}`} key={item.id}>
                                            <h2>
                                                <button
                                                    type="button"
                                                    aria-expanded={isOpen}
                                                    aria-controls={`faq-answer-${item.id}`}
                                                    onClick={() => setOpenId(isOpen ? null : item.id)}
                                                >
                                                    <span>{item.question}</span>
                                                    <span className="faq-toggle" aria-hidden="true">{isOpen ? '−' : '+'}</span>
                                                </button>
                                            </h2>
                                            <div
                                                id={`faq-answer-${item.id}`}
                                                className="faq-answer"
                                                hidden={!isOpen}
                                            >
                                                <p>{item.answer}</p>
                                            </div>
                                        </article>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="faq-empty">
                                <h2>No matching answers</h2>
                                <p>Try another search or choose a different category.</p>
                            </div>
                        )}
                    </>
                )}

                <div className="faq-contact-card">
                    <div>
                        <span>Still need help?</span>
                        <h2>Our support team is ready.</h2>
                    </div>
                    <Link to="/contact">Contact us →</Link>
                </div>
            </section>
        </main>
    );
}
