import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/useAuth';

function CustomerOnlyRoute() {
    const { authLoading, isAdmin } = useAuth();

    if (authLoading) {
        return <p className="route-loading">Checking account…</p>;
    }

    if (isAdmin) {
        return <Navigate to="/admin" replace />;
    }

    return <Outlet />;
}

export default CustomerOnlyRoute;
