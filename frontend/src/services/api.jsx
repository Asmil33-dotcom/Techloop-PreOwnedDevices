import axios from 'axios';

const apiBaseUrl = (
    import.meta.env.VITE_API_BASE_URL ||
    (import.meta.env.DEV ? 'http://127.0.0.1:8000' : window.location.origin)
).replace(/\/$/, '');

const api = axios.create({
    baseURL: `${apiBaseUrl}/api/`,
});

// Automatically attach access token from sessionStorage (scoped to current tab)
api.interceptors.request.use(
    (config) => {
        const token = sessionStorage.getItem('access_token');

        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }

        return config;
    },
    (error) => Promise.reject(error)
);

// Handle expired access token
api.interceptors.response.use(
    (response) => response,

    async (error) => {
        const originalRequest = error.config;

        if (
            error.response?.status === 401 &&
            !originalRequest._retry &&
            !originalRequest.url.includes('token/') 
        ) {
            originalRequest._retry = true;

            try {
                const refreshToken = sessionStorage.getItem('refresh_token');

                if (!refreshToken) {
                    throw new Error('Refresh token not found');
                }

                // Request a new access token
                const response = await axios.post(
                    `${apiBaseUrl}/api/token/refresh/`,
                    {
                        refresh: refreshToken
                    }
                );

                const newAccessToken = response.data.access;

                // Store new access token in sessionStorage
                sessionStorage.setItem(
                    'access_token',
                    newAccessToken
                );

                if (response.data.refresh) {
                    sessionStorage.setItem(
                        'refresh_token',
                        response.data.refresh
                    );
                }

                // Retry the original failed request
                originalRequest.headers.Authorization =
                    `Bearer ${newAccessToken}`;

                return api(originalRequest);

            } catch {

                // Refresh token is invalid, expired, or blacklisted
                sessionStorage.removeItem('access_token');
                sessionStorage.removeItem('refresh_token');
                localStorage.removeItem('access_token');
                localStorage.removeItem('refresh_token');

                window.location.href = '/login';

                return Promise.reject(error);
            }
        }

        return Promise.reject(error);
    }
);

export default api;