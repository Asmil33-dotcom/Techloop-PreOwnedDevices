import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getTopRatedReviews } from '../../services/reviewsService';
import './TopReviews.css';

/* Avatar colour pool */
const AVATAR_COLORS = [
    ['#7047eb', '#f0edff'],
    ['#e05fb5', '#fdf0fa'],
    ['#f07430', '#fff3ed'],
    ['#2ea87e', '#ebfbf4'],
    ['#3b7dd8', '#edf4ff'],
];

function initials(name = '') {
    return name
        .split(' ')
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? '')
        .join('');
}

export default function TopReviews() {
    const [reviews, setReviews] = useState([]);

    useEffect(() => {
        let active = true;
        getTopRatedReviews()
            .then((data) => { if (active && Array.isArray(data)) setReviews(data.slice(0, 3)); })
            .catch((err) => console.error('Failed to load reviews:', err));
        return () => { active = false; };
    }, []);

    if (!reviews.length) return null;

    return (
        <section className="tr-section" aria-labelledby="tr-heading">

            {/* ── Header banner ── */}
            <div className="tr-header">
                <div className="tr-header-left">
                    <span className="tr-label">FIVE-STAR FEEDBACK</span>
                    <h2 id="tr-heading">What customers love about TechLoop</h2>
                    <p className="tr-sub">Real reviews from real buyers — no filters, no fluff.</p>
                </div>
                <div className="tr-header-right">
                    <div className="tr-rating-pill">
                        <span className="tr-stars">★★★★★</span>
                        <span className="tr-rating-num">5.0</span>
                        <span className="tr-rating-label">Customer rating</span>
                    </div>
                    <Link className="tr-view-all" to="/reviews">View all reviews →</Link>
                </div>
            </div>

            {/* ── Review cards ── */}
            <div className="tr-grid">
                {reviews.map((review, idx) => {
                    const [fg, bg] = AVATAR_COLORS[idx % AVATAR_COLORS.length];
                    const name = review.user_name || 'Customer';
                    return (
                        <article className="tr-card" key={review.id}>
                            {/* Big decorative quote */}
                            <div className="tr-quote-mark">"</div>

                            {/* Stars */}
                            <div className="tr-card-stars" aria-label="5 out of 5 stars">★★★★★</div>

                            {/* Comment */}
                            <p className="tr-comment">{review.comment}</p>

                            {/* Reviewer */}
                            <div className="tr-reviewer">
                                <div
                                    className="tr-avatar"
                                    style={{ background: bg, color: fg }}
                                    aria-hidden="true"
                                >
                                    {initials(name)}
                                </div>
                                <div>
                                    <strong className="tr-name">{name}</strong>
                                    <span className="tr-verified">✔ Verified buyer</span>
                                </div>
                            </div>
                        </article>
                    );
                })}
            </div>

        </section>
    );
}
