import { Link, useParams } from 'react-router-dom';
import './OrderSuccess.css';

function OrderSuccess() {
    const { orderId } = useParams();
    return (
        <div className="order-success">
            <div className="success-icon" aria-hidden="true">✓</div>
            <h1>Order Placed Successfully!</h1>
            <p>Thank you for your order. We've received your payment and are getting it ready.</p>
            <div className="success-actions">
                <Link to={`/orders/${orderId}`} className="primary-button">View Order Details</Link>
                <Link to="/products" className="secondary-button">Continue Shopping</Link>
            </div>
        </div>
    );
}

export default OrderSuccess;
