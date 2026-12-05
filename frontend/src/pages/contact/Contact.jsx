import { useState } from 'react';
import api from '../../services/api';
import { useAuth } from '../../context/useAuth';
import { useNotifications } from '../../context/NotificationContext';
import './Contact.css';

const initialForm = {
    name: '',
    email: '',
    phone: '',
    category: '',
    orderNumber: '',
    subject: '',
    message: '',
};

function Contact() {
    const { isAdmin } = useAuth();
    const { notify } = useNotifications();
    const [form, setForm] = useState(initialForm);
    const [submitting, setSubmitting] = useState(false);
    const [errors, setErrors] = useState({});

    function updateField(event) {
        const { name, value } = event.target;
        setForm((current) => ({ ...current, [name]: value }));
        setErrors((current) => ({ ...current, [name]: '' }));
    }

    function validate() {
        const nextErrors = {};

        if (!form.name.trim()) nextErrors.name = 'Enter your name.';
        if (!form.email.trim()) nextErrors.email = 'Enter your email address.';
        else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
            nextErrors.email = 'Enter a valid email address.';
        }
        if (form.phone.trim() && !/^[+\d][\d\s()-]{7,19}$/.test(form.phone.trim())) {
            nextErrors.phone = 'Enter a valid phone number.';
        }
        if (!form.category) nextErrors.category = 'Choose a topic.';
        if (!form.subject.trim()) nextErrors.subject = 'Enter a subject.';
        if (!form.message.trim()) nextErrors.message = 'Enter your message.';
        else if (form.message.trim().length < 10) {
            nextErrors.message = 'Please add a little more detail (at least 10 characters).';
        }

        return nextErrors;
    }

    async function handleSubmit(event) {
        event.preventDefault();
        const nextErrors = validate();

        if (Object.keys(nextErrors).length > 0) {
            setErrors(nextErrors);
            notify('Please check the highlighted fields.', 'error');
            return;
        }

        setSubmitting(true);
        try {
            await api.post('contact-messages/', {
                name: form.name.trim(),
                email: form.email.trim(),
                phone: form.phone.trim(),
                category: form.category,
                order_number: form.orderNumber.trim(),
                subject: form.subject.trim(),
                message: form.message.trim(),
            });
            setSubmitting(false);
            setForm(initialForm);
            setErrors({});
            notify('Your message has been sent. We’ll get back to you soon.');
        } catch (submitError) {
            const data = submitError.response?.data;
            const serverErrors = data && typeof data === 'object'
                ? Object.fromEntries(Object.entries(data).map(([field, messages]) => [
                    field === 'order_number' ? 'orderNumber' : field,
                    Array.isArray(messages) ? messages.join(' ') : String(messages),
                ]))
                : {};
            setErrors(serverErrors);
            notify(
                submitError.response?.data?.detail ||
                'We couldn’t send your message. Please try again.',
                'error'
            );
            setSubmitting(false);
        }
    }

    return (
        <main className="contact-page">
            <section className="contact-hero">
                <span className="contact-eyebrow">Contact us</span>
                <h1>How can we help?</h1>
                <p>Send us a message and our TechLoop team will get back to you as soon as possible.</p>
            </section>

            <section className="contact-layout">
                <aside className="contact-details" aria-label="Contact information">
                    <h2>Get in touch</h2>
                    <p>Choose the best way to reach us.</p>

                    <a className="contact-detail" href="mailto:support@techloop.com">
                        <span className="contact-detail-icon" aria-hidden="true">✉</span>
                        <span>
                            <strong>Email</strong>
                            support@techloop.com
                        </span>
                    </a>

                    <a className="contact-detail" href="tel:+919876543210">
                        <span className="contact-detail-icon" aria-hidden="true">☎</span>
                        <span>
                            <strong>Phone</strong>
                            +91 98765 43210
                        </span>
                    </a>

                    <div className="contact-detail">
                        <span className="contact-detail-icon" aria-hidden="true">◷</span>
                        <span>
                            <strong>Support hours</strong>
                            Monday–Saturday, 9 AM–6 PM
                        </span>
                    </div>

                    <div className="contact-detail">
                        <span className="contact-detail-icon" aria-hidden="true">⌖</span>
                        <span>
                            <strong>Location</strong>
                            Kerala, India
                        </span>
                    </div>
                </aside>

                <div className="contact-form-card">
                    <div className="contact-form-heading">
                        <h2>Send a message</h2>
                        <p>Fields marked with * are required.</p>
                    </div>

                    {isAdmin ? (
                        <p>Admin accounts can view contact information but cannot submit customer support requests.</p>
                    ) : (
                    <form className="contact-form" onSubmit={handleSubmit} noValidate>
                        <div className="contact-field contact-field-full">
                            <label htmlFor="contact-category">Topic *</label>
                            <select
                                id="contact-category"
                                name="category"
                                value={form.category}
                                onChange={updateField}
                                aria-invalid={Boolean(errors.category)}
                            >
                                <option value="">Choose a topic</option>
                                <option value="order">Order or delivery</option>
                                <option value="product">Product question</option>
                                <option value="payment">Payment or refund</option>
                                <option value="return">Return or exchange</option>
                                <option value="account">Account support</option>
                                <option value="other">Other</option>
                            </select>
                            {errors.category && <span className="contact-field-error">{errors.category}</span>}
                        </div>

                        <div className="contact-field">
                            <label htmlFor="contact-name">Name *</label>
                            <input
                                id="contact-name"
                                name="name"
                                value={form.name}
                                onChange={updateField}
                                placeholder="Your full name"
                                autoComplete="name"
                                aria-invalid={Boolean(errors.name)}
                            />
                            {errors.name && <span className="contact-field-error">{errors.name}</span>}
                        </div>

                        <div className="contact-field">
                            <label htmlFor="contact-email">Email *</label>
                            <input
                                id="contact-email"
                                name="email"
                                type="email"
                                value={form.email}
                                onChange={updateField}
                                placeholder="you@example.com"
                                autoComplete="email"
                                aria-invalid={Boolean(errors.email)}
                            />
                            {errors.email && <span className="contact-field-error">{errors.email}</span>}
                        </div>

                        <div className="contact-field">
                            <label htmlFor="contact-phone">Phone</label>
                            <input
                                id="contact-phone"
                                name="phone"
                                type="tel"
                                value={form.phone}
                                onChange={updateField}
                                placeholder="+91 98765 43210"
                                autoComplete="tel"
                                aria-invalid={Boolean(errors.phone)}
                            />
                            {errors.phone && <span className="contact-field-error">{errors.phone}</span>}
                        </div>

                        <div className="contact-field">
                            <label htmlFor="contact-order">Order number</label>
                            <input
                                id="contact-order"
                                name="orderNumber"
                                value={form.orderNumber}
                                onChange={updateField}
                                placeholder="Optional"
                            />
                        </div>

                        <div className="contact-field contact-field-full">
                            <label htmlFor="contact-subject">Subject *</label>
                            <input
                                id="contact-subject"
                                name="subject"
                                value={form.subject}
                                onChange={updateField}
                                placeholder="Briefly describe what you need"
                                aria-invalid={Boolean(errors.subject)}
                            />
                            {errors.subject && <span className="contact-field-error">{errors.subject}</span>}
                        </div>

                        <div className="contact-field contact-field-full">
                            <label htmlFor="contact-message">Message *</label>
                            <textarea
                                id="contact-message"
                                name="message"
                                value={form.message}
                                onChange={updateField}
                                placeholder="Tell us how we can help..."
                                rows="6"
                                aria-invalid={Boolean(errors.message)}
                            />
                            {errors.message && <span className="contact-field-error">{errors.message}</span>}
                        </div>

                        <div className="contact-submit-row contact-field-full">
                            <p>We usually reply within one business day.</p>
                            <button type="submit" disabled={submitting}>
                                {submitting ? 'Sending…' : 'Send message'}
                            </button>
                        </div>
                    </form>
                    )}
                </div>
            </section>
        </main>
    );
}

export default Contact;
