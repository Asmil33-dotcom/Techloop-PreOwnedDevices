import { useState, useEffect } from 'react';
import { AuthContext } from './authContext.js';
import api from '../services/api';

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [authLoading, setAuthLoading] = useState(true);
    const [isAuthenticated, setIsAuthenticated] = useState(
        !!sessionStorage.getItem('access_token')
    );
    const [loading, setLoading] = useState(false);
    const isAdmin = Boolean(
        user && (user.role === 'admin' || user.is_staff || user.is_superuser)
    );
    const isCustomer = Boolean(user && user.role === 'customer' && !isAdmin);

    // Restore existing session for the current tab
    useEffect(() => {
        const restoreSession = async () => {
            try {
                // Clear any legacy localStorage tokens to prevent persistent cross-tab state sharing
                localStorage.removeItem('access_token');
                localStorage.removeItem('refresh_token');

                const token = sessionStorage.getItem('access_token');
                const refreshToken = sessionStorage.getItem('refresh_token');

                if (!token && !refreshToken) {
                    setUser(null);
                    setIsAuthenticated(false);
                    return;
                }

                const response = await api.get('accounts/me/');

                setUser(response.data);
                setIsAuthenticated(true);

            } catch (error) {
                console.error('Session restoration failed:', error);

                sessionStorage.removeItem('access_token');
                sessionStorage.removeItem('refresh_token');
                localStorage.removeItem('access_token');
                localStorage.removeItem('refresh_token');

                setUser(null);
                setIsAuthenticated(false);

            } finally {
                setAuthLoading(false);
            }
        };

        restoreSession();
    }, []);

    function storeSession(data) {
        const { access, refresh, user: authenticatedUser } = data;
        if (!access || !refresh || !authenticatedUser) {
            throw new Error('The server returned an invalid login response.');
        }

        // Store tokens strictly in sessionStorage (isolated to current browser tab, expires on tab close)
        sessionStorage.setItem('access_token', access);
        sessionStorage.setItem('refresh_token', refresh);

        // Ensure legacy localStorage is clean to prevent cross-tab state sharing or persistence
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');

        setUser(authenticatedUser);
        setIsAuthenticated(true);

        sessionStorage.removeItem('verification_email');
        sessionStorage.removeItem('otp_resend_after');
        return authenticatedUser;
    }

    const login = async (email, password) => {
        const response = await api.post('token/', {
            email,
            password
        });
        return storeSession(response.data);
    };

    const loginWithGoogle = async (code) => {
        const response = await api.post('accounts/google/', { code });
        return storeSession(response.data);
    };

    // Logout: invalidates token on backend and clears tab session
    const logout = async () => {
        const refreshToken = sessionStorage.getItem('refresh_token') || localStorage.getItem('refresh_token');

        // Immediately wipe tokens from storage and local state
        sessionStorage.removeItem('access_token');
        sessionStorage.removeItem('refresh_token');
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');

        setUser(null);
        setIsAuthenticated(false);

        // Inform backend to blacklist the refresh token
        if (refreshToken) {
            try {
                await api.post('accounts/logout/', { refresh: refreshToken });
            } catch (error) {
                console.warn('Backend logout token invalidation:', error);
            }
        }
    };

    const value = {
        user,
        isAuthenticated,
        isAdmin,
        isCustomer,
        authLoading,
        loading,
        setLoading,
        login,
        loginWithGoogle,
        updateUser: setUser,
        logout
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}
