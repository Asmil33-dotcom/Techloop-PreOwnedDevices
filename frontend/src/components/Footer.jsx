
import { Link } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import './Footer.css';

const Footer = () => {
  const { isAdmin, isCustomer } = useAuth();

  return (
    <footer className="footer">
      <div className="container footer-container">
        <div className="footer-brand">
          <h3 className="logo">Tech<span>Loop</span></h3>
          <p>Shop quality pre-owned phones, laptops, and accessories.</p>
        </div>

        <div className="footer-section">
          <h4>Account</h4>
          <ul className="footer-links">
            {isAdmin ? (
              <li><Link to="/admin">Admin dashboard</Link></li>
            ) : isCustomer ? (
              <li><Link to="/profile">Profile</Link></li>
            ) : null}
          </ul>
        </div>

        <div className="footer-section">
          <h4>Quick Links</h4>
          <ul className="footer-links">
            <li><Link to="/">Home</Link></li>
            <li><Link to="/products">Products</Link></li>
            {!isAdmin && <li><Link to="/cart">Cart</Link></li>}
          </ul>
        </div>

        <div className="footer-section">
          <h4>Help</h4>
          <ul className="footer-links">
            <li><Link to="/contact">Contact</Link></li>
            <li><Link to="/faq">FAQs</Link></li>
          </ul>
        </div>
      </div>
      <div className="footer-bottom container">
        &copy; {new Date().getFullYear()} TechLoop. All rights reserved.
      </div>
    </footer>
  );
};

export default Footer;
