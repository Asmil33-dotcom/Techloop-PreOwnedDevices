import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/useAuth';

function AdminRoute() {
    const { isAuthenticated, authLoading, isAdmin } = useAuth();
    if (authLoading) return <p className="route-loading">Checking admin access…</p>;
    if (!isAuthenticated) return <Navigate to="/login" replace />;
    if (!isAdmin) {
        return <Navigate to="/" replace />;
    }
    return <Outlet />;
}

export default AdminRoute;
