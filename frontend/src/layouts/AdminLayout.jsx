import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import Breadcrumbs from '../components/Breadcrumbs';
import { useAuth } from '../context/useAuth';
import './Admin.css';

const navigationSections = [
    {
        id: 'workspace',
        label: 'Workspace',
        items: [{ path: '', label: 'Overview' }]
    },
    {
        id: 'catalog',
        label: 'Catalog',
        items: [
            { path: 'inventory', label: 'Products' },
            { path: 'categories', label: 'Categories' },
            { path: 'combo-offers', label: 'Combo offers' }
        ]
    },
    {
        id: 'sales',
        label: 'Sales',
        items: [
            { path: 'orders', label: 'Orders' },
            { path: 'returns', label: 'Returns & cancellations' }
        ]
    },
    {
        id: 'customers',
        label: 'Customers',
        items: [
            { path: 'customers', label: 'Customer accounts' },
            { path: 'wallets', label: 'Wallets' }
        ]
    },
    {
        id: 'marketing',
        label: 'Marketing',
        items: [{ path: 'coupons', label: 'Coupons' }]
    },
    {
        id: 'support',
        label: 'Support',
        items: [
            { path: 'reviews', label: 'Reviews' },
            { path: 'contact-messages', label: 'Contact messages' },
            { path: 'faqs', label: 'FAQs' }
        ]
    }
];

function AdminLayout() {
    const { logout } = useAuth();
    const navigate = useNavigate();

    function handleLogout() {
        logout();
        navigate('/login', { replace: true });
    }

    return (
        <div className="admin-shell">
            <aside className="admin-sidebar">
                <Link to="/admin" className="admin-logo">
                    Tech<span>Loop</span>
                    <small>ADMIN</small>
                </Link>

                <nav className="admin-navigation" aria-label="Admin navigation">
                    {navigationSections.map((section) => (
                        <section
                            key={section.id}
                            className="admin-nav-section"
                            aria-labelledby={`admin-nav-${section.id}`}
                        >
                            <h2 id={`admin-nav-${section.id}`} className="admin-nav-section-heading">
                                {section.label}
                            </h2>
                            <div className="admin-nav-section-links">
                                {section.items.map((item) => (
                                    <NavLink key={item.path || 'overview'} to={item.path} end={!item.path}>
                                        {item.label}
                                    </NavLink>
                                ))}
                            </div>
                        </section>
                    ))}
                </nav>

            </aside>

            <section className="admin-main">
                <header className="admin-topbar">
                    <div><p>STORE MANAGEMENT</p><h1>Admin panel</h1></div>
                    <div className="admin-topbar-actions">
                        <Link to="/" className="admin-store-link">View storefront</Link>
                        <button
                            type="button"
                            className="admin-logout-button"
                            onClick={handleLogout}
                        >
                            Log out
                        </button>
                    </div>
                </header>
                <Breadcrumbs />
                <Outlet />
            </section>
        </div>
    );
}

export default AdminLayout;
