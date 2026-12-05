import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/useAuth';

function GuestRoute() {
    const { isAuthenticated, authLoading, isAdmin } = useAuth();

    if (authLoading) {
        return <h2>Checking your account…</h2>;
    }

    if (isAuthenticated) {
        return <Navigate to={isAdmin ? '/admin' : '/'} replace />;
    }

    return <Outlet />;
}

export default GuestRoute;