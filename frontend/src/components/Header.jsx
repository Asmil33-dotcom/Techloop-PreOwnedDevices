import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { useWishlist } from '../context/useWishlist';
import { useCart } from '../context/useCart';
import './Header.css';

function SearchIcon() {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.2 4.2" /></svg>;
}

function CartIcon() {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l1.8 10.1a2 2 0 0 0 2 1.7h7.8a2 2 0 0 0 1.9-1.5L20 8H7" /><circle cx="9" cy="20" r="1" /><circle cx="17" cy="20" r="1" /></svg>;
}

function HeartIcon() {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.7a5.5 5.5 0 0 0-7.8 0L12 5.8l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.9-8.5a5.5 5.5 0 0 0-.1-7.8Z" /></svg>;
}

function MenuIcon() {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>;
}

function Header() {
    const { isAuthenticated, isAdmin, isCustomer } = useAuth();
    const { items: wishlistItems } = useWishlist();
    const { cartCount } = useCart();
    const wishlistCount = Array.isArray(wishlistItems) ? wishlistItems.length : 0;

    const [search, setSearch] = useState('');
    const [menuOpen, setMenuOpen] = useState(false);

    const navigate = useNavigate();

    const handleSearch = (e) => {
        e.preventDefault();

        if (search.trim()) {
            navigate(`/products?search=${encodeURIComponent(search)}`);
        }
    };

    return (
        <header className="header">

            <div className="header-container">

                {/* Logo */}
                <Link to="/" className="logo" aria-label="TechLoop home">
                    Tech<span>Loop</span>
                </Link>

                {/* Navigation */}
                <nav className={`nav-links ${menuOpen ? 'active' : ''}`}>
                    <Link to="/" onClick={() => setMenuOpen(false)}>
                        Home
                    </Link>

                    <Link to="/products" onClick={() => setMenuOpen(false)}>
                        Products
                    </Link>

                </nav>

                {/* Search */}
                <form className="header-search" onSubmit={handleSearch}>
                    <input
                        type="text"
                        placeholder="Search products…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />

                    <button type="submit" aria-label="Search"><SearchIcon /></button>
                </form>

                {/* Actions */}
                <div className="header-actions">

                    {isCustomer && (
                        <Link to="/wishlist" className="wishlist-icon" aria-label={`View wishlist (${wishlistCount} items)`}>
                            <span className="icon-badge-wrapper">
                                <HeartIcon />
                                {wishlistCount > 0 && (
                                    <span className="header-badge" aria-label={`${wishlistCount} wishlist items`}>
                                        {wishlistCount > 99 ? '99+' : wishlistCount}
                                    </span>
                                )}
                            </span>
                            <span className="wishlist-label">Wishlist</span>
                        </Link>
                    )}

                    {(!isAuthenticated || isCustomer) && (
                        <Link to="/cart" className="cart-icon" aria-label={`View cart (${cartCount} items)`}>
                            <span className="icon-badge-wrapper">
                                <CartIcon />
                                {cartCount > 0 && (
                                    <span className="header-badge" aria-label={`${cartCount} cart items`}>
                                        {cartCount > 99 ? '99+' : cartCount}
                                    </span>
                                )}
                            </span>
                            <span className="cart-label">Cart</span>
                        </Link>
                    )}

                    {isAdmin ? (
                        <Link to="/admin" className="profile-btn">Admin dashboard</Link>
                    ) : isCustomer ? (
                        <Link to="/profile" className="profile-btn">Profile</Link>
                    ) : !isAuthenticated ? (
                        <div className="auth-buttons">
                            <Link to="/login" className="login-btn">
                                Sign in
                            </Link>
                            <Link to="/register" className="signup-btn">
                                Create account
                            </Link>
                        </div>
                    ) : null}

                </div>

                {/* Mobile Menu */}
                <button
                    className="menu-toggle"
                    onClick={() => setMenuOpen(!menuOpen)}
                    aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                    aria-expanded={menuOpen}
                >
                    <MenuIcon />
                </button>

            </div>
        </header>
    );
}

export default Header;
