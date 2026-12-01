import api from './api';

export async function getWallet() {
    const response = await api.get('wallets/me/');
    return response.data;
}

export async function getWalletTransactions(params = {}) {
    const response = await api.get('wallets/transactions/', { params });
    return Array.isArray(response.data) ? response.data : response.data?.results || [];
}

export async function payWalletOrder(orderId) {
    const response = await api.post(`wallets/pay/${orderId}/`);
    return response.data;
}

export async function getAdminWallets(params = {}) {
    const response = await api.get('wallets/admin/', { params });
    return response.data;
}

export async function getAdminWallet(walletId) {
    const response = await api.get(`wallets/admin/${walletId}/`);
    return response.data;
}

export async function adjustAdminWallet(walletId, data) {
    const response = await api.post(`wallets/admin/${walletId}/adjust/`, data);
    return response.data;
}

export async function createWalletDeposit(amount) {
    const response = await api.post('wallets/deposit/create/', { amount });
    return response.data;
}

export async function verifyWalletDeposit(paymentDetails) {
    const response = await api.post('wallets/deposit/verify/', paymentDetails);
    return response.data;
}
