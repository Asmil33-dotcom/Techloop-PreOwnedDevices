import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/useAuth';

function ProtectedRoute() {
    const { isAuthenticated, authLoading, isAdmin } = useAuth();

    if (authLoading) {
        return <h2>Checking your account…</h2>;
    }

    if (!isAuthenticated) {
        return <Navigate to="/login" replace />;
    }

    if (isAdmin) {
        return <Navigate to="/admin" replace />;
    }

    return <Outlet />;
}

export default ProtectedRoute;