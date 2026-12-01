import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/useAuth';

function AdminRoute() {
    const { isAuthenticated, authLoading, user } = useAuth();
    if (authLoading) return <p className="route-loading">Checking admin access…</p>;
    if (!isAuthenticated) return <Navigate to="/login" replace />;
    if (user?.role !== 'admin' && !user?.is_staff && !user?.is_superuser) {
        return <Navigate to="/" replace />;
    }
    return <Outlet />;
}

export default AdminRoute;
