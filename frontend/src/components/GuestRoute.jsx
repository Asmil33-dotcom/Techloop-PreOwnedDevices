import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/useAuth';

function GuestRoute() {
    const { isAuthenticated, authLoading, user } = useAuth();

    if (authLoading) {
        return <h2>Checking your account…</h2>;
    }

    if (isAuthenticated) {
        const isAdmin = user?.role === 'admin' || user?.is_staff;
        return <Navigate to={isAdmin ? '/admin' : '/'} replace />;
    }

    return <Outlet />;
}

export default GuestRoute;