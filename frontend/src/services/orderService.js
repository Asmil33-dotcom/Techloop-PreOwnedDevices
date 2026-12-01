import api from './api';

export async function createOrder({ address_id, payment_method }) {
    const response = await api.post('orders/checkout/', {
        address_id,
        payment_method,
    });
    return response.data;
}

export async function getOrder(orderId) {
    const response = await api.get(`orders/${orderId}/`);
    return response.data;
}

export async function getOrders() {
    const response = await api.get('orders/');
    return Array.isArray(response.data) ? response.data : response.data?.results || [];
}

export async function verifyRazorpayPayment(orderId, paymentDetails) {
    const response = await api.post(
        `orders/${orderId}/verify-payment/`,
        paymentDetails
    );
    return response.data;
}

export async function retryPayment(orderId, paymentMethod) {
    const response = await api.post(
        `orders/${orderId}/retry-payment/`,
        { payment_method: paymentMethod }
    );
    return response.data;
}

export async function markPaymentFailed(orderId) {
    const response = await api.post(`orders/${orderId}/payment-failed/`);
    return response.data;
}

export async function cancelOrder(orderId, data) {
    const response = await api.post(`orders/${orderId}/cancel/`, data);
    return response.data;
}

export async function returnOrder(orderId, data) {
    const response = await api.post(`orders/${orderId}/return/`, data);
    return response.data;
}

export async function getAdminReturns(params = {}) {
    const response = await api.get('orders/admin/returns/', { params });
    return Array.isArray(response.data) ? response.data : response.data?.results || [];
}

export async function adminReturnAction(orderId, { action, admin_comment = '' }) {
    const response = await api.post(`orders/admin/returns/${orderId}/action/`, {
        action,
        admin_comment,
    });
    return response.data;
}

export async function getCustomerReturns() {
    const response = await api.get('orders/returns/');
    return Array.isArray(response.data) ? response.data : response.data?.results || [];
}

