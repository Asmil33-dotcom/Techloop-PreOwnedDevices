import { Link, useLocation } from 'react-router-dom';
import './Breadcrumbs.css';

// Pages that should NOT show breadcrumbs
const HIDDEN_PATHS = new Set(['/login', '/register', '/verify-otp', '/forgot-password', '/learn-more']);

const pageLabels = {
    '/': 'Home',
    '/contact': 'Contact us',
    '/faq': 'FAQs',
    '/products': 'Products',
    '/combo-offers': 'Combo offers',
    '/reviews': 'Reviews',
    '/cart': 'Cart',
    '/checkout': 'Checkout',
    '/orders': 'My orders',
    '/profile': 'Profile',
    '/wishlist': 'Wishlist',
    '/learn-more': 'Learn more',
    '/admin': 'Overview',
    '/admin/inventory': 'Products',
    '/admin/combo-offers': 'Combo offers',
    '/admin/products/new': 'Add product',
    '/admin/categories': 'Categories',
    '/admin/coupons': 'Coupons',
    '/admin/customers': 'Customers',
    '/admin/orders': 'Orders',
    '/admin/reviews': 'Reviews',
    '/admin/contact-messages': 'Contact messages',
    '/admin/faqs': 'FAQs'
};

function withHome(items) {
    return [{ label: '🏠 Home', to: '/' }, ...items];
}

function getBreadcrumbs(pathname) {
    const path = pathname.replace(/\/+$/, '') || '/';

    // Hide on root and auth/landing pages
    if (path === '/' || HIDDEN_PATHS.has(path)) return [];

    if (path.startsWith('/admin')) {
        if (path === '/admin') return withHome([{ label: 'Overview' }]);

        if (path === '/admin/products/new') {
            return withHome([
                { label: 'Admin', to: '/admin' },
                { label: 'Products', to: '/admin/inventory' },
                { label: pageLabels[path] }
            ]);
        }

        if (/^\/admin\/products\/[^/]+\/edit$/.test(path)) {
            return withHome([
                { label: 'Admin', to: '/admin' },
                { label: 'Products', to: '/admin/inventory' },
                { label: 'Edit product' }
            ]);
        }

        return withHome([
            { label: 'Admin', to: '/admin' },
            { label: pageLabels[path] || 'Page' }
        ]);
    }

    if (/^\/products\/[^/]+$/.test(path)) {
        return [
            { label: '🏠 Home', to: '/' },
            { label: 'Products', to: '/products' },
            { label: 'Product details' }
        ];
    }

    if (/^\/combo-offers\/[^/]+$/.test(path)) {
        return [
            { label: '🏠 Home', to: '/' },
            { label: 'Combo offers', to: '/combo-offers' },
            { label: 'Combo offer details' }
        ];
    }

    if (/^\/orders\/[^/]+$/.test(path)) {
        return withHome([
            { label: 'My orders', to: '/orders' },
            { label: 'Order details' }
        ]);
    }

    return withHome([{ label: pageLabels[path] || 'Page' }]);
}

function Breadcrumbs() {
    const { pathname } = useLocation();
    const items = getBreadcrumbs(pathname);

    if (items.length === 0) return null;

    return (
        <nav className="breadcrumbs" aria-label="Breadcrumb">
            <ol>
                {items.map((item, index) => {
                    const isCurrent = index === items.length - 1;

                    return (
                        <li key={`${item.label}-${index}`}>
                            {item.to && !isCurrent ? (
                                <Link to={item.to}>{item.label}</Link>
                            ) : (
                                <span aria-current={isCurrent ? 'page' : undefined}>
                                    {item.label}
                                </span>
                            )}
                        </li>
                    );
                })}
            </ol>
        </nav>
    );
}

export default Breadcrumbs;
