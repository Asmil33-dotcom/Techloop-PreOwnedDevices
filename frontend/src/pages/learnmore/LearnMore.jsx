import { Link } from 'react-router-dom';
import HowItWorks from './HowItWorks';
import './LearnMore.css';
import './HowItWorks.css';

const features = [
    {
        icon: '🛍️',
        title: 'Curated Quality',
        desc: 'Every item is carefully inspected before listing. We only sell what we stand behind.',
    },
    {
        icon: '⏱️',
        title: '5-Minute Reservation',
        desc: 'Clicking "Buy" reserves the item exclusively for you for 5 minutes — no pressure, no rush.',
    },
    {
        icon: '🔒',
        title: 'Secure Checkout',
        desc: 'All payments are encrypted. Shop confidently with our safe and fast checkout process.',
    },
    {
        icon: '♻️',
        title: 'Sustainable Shopping',
        desc: 'Give pre-loved gadgets a second life. Better for your wallet and the planet.',
    },
    {
        icon: '📦',
        title: 'Fast & Safe Delivery',
        desc: 'We ship carefully packed orders across Kerala — delivered to your door.',
    },
    {
        icon: '💬',
        title: 'Dedicated Support',
        desc: 'Got a question? Our team is always here to help before and after your purchase.',
    },
];

const steps = [
    { step: '01', title: 'Browse & Discover', desc: 'Explore our hand-picked collection of quality second-hand phones, laptops, tablets, and accessories.' },
    { step: '02', title: 'Reserve Your Item', desc: 'Click "Buy" to place a 5-minute reservation. A countdown timer appears so you always know how much time is left.' },
    { step: '03', title: 'Complete Checkout', desc: 'Finish your purchase within the timer window. If the timer runs out, the item returns to stock — no charges made.' },
    { step: '04', title: 'Receive & Enjoy', desc: 'Once confirmed, we pack and ship your order promptly. Enjoy your premium device at a fair price.' },
];

export default function LearnMore() {
    return (
        <div className="lm-page">

            {/* ── Hero ── */}
            <section className="lm-hero">
                <div className="lm-hero-inner">
                    <span className="lm-hero-badge">About TechLoop</span>
                    <h1>Your Trusted Destination for<br /><span>Premium Second-Hand Finds</span></h1>
                    <p>
                        Welcome to your trusted destination for premium second-hand finds. We carefully curate
                        each item to ensure quality and reliability, giving pre-loved goods a new life.
                    </p>
                    <div className="lm-hero-actions">
                        <Link className="lm-btn-primary" to="/products">Shop Now →</Link>
                        <Link className="lm-btn-outline" to="/">Back to Home</Link>
                    </div>
                </div>
            </section>

            {/* ── How it works ── */}
            <section className="lm-section lm-how">
                <div className="lm-section-label">How It Works</div>
                <h2>Simple, Transparent Shopping</h2>
                <p className="lm-section-sub">
                    We built TechLoop to make second-hand shopping feel as smooth and trustworthy as buying new.
                </p>

                <div className="lm-steps">
                    {steps.map(({ step, title, desc }) => (
                        <div className="lm-step" key={step}>
                            <div className="lm-step-num">{step}</div>
                            <h3>{title}</h3>
                            <p>{desc}</p>
                        </div>
                    ))}
                </div>
            </section>

            {/* ── Interactive Explainer ── */}
            <section className="lm-section lm-explainer">
                <div className="lm-section-label">See It In Action</div>
                <h2>Watch How TechLoop Works</h2>
                <p className="lm-section-sub">
                    An interactive walkthrough of the full shopping experience — from browsing to checkout.
                </p>
                <HowItWorks />
            </section>

            {/* ── Reservation info highlight ── */}
            <section className="lm-reservation">
                <div className="lm-reservation-inner">
                    <div className="lm-res-icon">⏱️</div>
                    <div className="lm-res-text">
                        <h2>The 5-Minute Reservation</h2>
                        <p>
                            When you find something you love, clicking <strong>"Buy"</strong> reserves the item in
                            your cart for exactly <strong>five minutes</strong>. You'll see a visible countdown timer
                            helping you complete your purchase without rush.
                        </p>
                        <p>
                            Please note — if the checkout isn't finished in that time, the item safely returns to
                            available stock for others. We thoroughly check all items so you can shop with confidence
                            and proceed to a quick checkout.
                        </p>
                    </div>
                </div>
            </section>

            {/* ── Features grid ── */}
            <section className="lm-section lm-features">
                <div className="lm-section-label">Why TechLoop</div>
                <h2>Everything You'd Expect — and More</h2>
                <div className="lm-features-grid">
                    {features.map(({ icon, title, desc }) => (
                        <div className="lm-feature-card" key={title}>
                            <div className="lm-feature-icon">{icon}</div>
                            <h3>{title}</h3>
                            <p>{desc}</p>
                        </div>
                    ))}
                </div>
            </section>

            {/* ── CTA ── */}
            <section className="lm-cta">
                <h2>Ready to find your next tech device?</h2>
                <p>Browse our curated collection and grab a great deal today.</p>
                <Link className="lm-btn-primary" to="/products">Browse Products →</Link>
            </section>

        </div>
    );
}
