import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';

import Login from './pages/auth/login';
import Register from './pages/auth/register';
import VerifyOTP from './pages/auth/verifyotp';
import ForgotPassword from './pages/auth/ForgotPassword';
import AdminLayout from './layouts/AdminLayout';
import AdminDashboard from './pages/admin/Dashboard/Dashboard';
import AdminInventory from './pages/admin/Inventory';
import AdminComboOffers from './pages/admin/ComboOffers';
import AddProduct from './pages/admin/AddProduct';
import AdminCategories from './pages/admin/Categories';
import AdminCoupons from './pages/admin/Coupons';
import AdminCustomers from './pages/admin/Customers';
import AdminReviews from './pages/admin/Reviews/Reviews';
import AdminContactMessages from './pages/admin/ContactMessages';
import AdminFAQs from './pages/admin/AdminFAQs';
import AdminOrders from './pages/admin/Orders/Orders';
import AdminReturns from './pages/admin/Returns/Returns';
import AdminWallets from './pages/admin/Wallets';

import Home from './pages/home/Home';
import LearnMore from './pages/learnmore/LearnMore';
import Contact from './pages/contact/Contact';
import FAQ from './pages/faq/FAQ';
import Products from './pages/products/Products';
import ProductDetails from './pages/products/ProductDetails';
import ComboOfferDetails from './pages/products/ComboOfferDetails';
import Reviews from './pages/reviews/Reviews';
import Cart from './pages/cart/Cart';
import Checkout from './pages/checkout/Checkout';
import OrderConfirmation from './pages/orders/OrderConfirmation';
import OrderSuccess from './pages/orders/OrderSuccess';
import PaymentStatus from './pages/orders/PaymentStatus';
import Orders from './pages/orders/Orders';
import Profile from './pages/profile/Profile';
import Wishlist from './pages/wishlist/Wishlist';
import Wallet from './pages/wallet/Wallet';

import { AuthProvider } from './context/AuthContext.jsx';
import { NotificationProvider } from './context/NotificationContext.jsx';
import { WishlistProvider } from './context/WishlistContext.jsx';
import { CartProvider } from './context/CartContext.jsx';

import ProtectedRoute from './components/ProtectedRoute';
import CustomerOnlyRoute from './components/CustomerOnlyRoute';
import GuestRoute from './components/GuestRoute';
import ScrollToTop from './components/ScrollToTop';
import Header from './components/Header';
import Footer from './components/Footer';
import AdminRoute from './components/AdminRoute';
import Breadcrumbs from './components/Breadcrumbs';

function AppRoutes() {
    const location = useLocation();
    const isAdminArea = location.pathname.startsWith('/admin');
    return <>
        <ScrollToTop />
        {!isAdminArea && <Header />}
        {!isAdminArea && <Breadcrumbs />}
        <Routes>
                    <Route path="/" element={<Home />} />
                    <Route path="/learn-more" element={<LearnMore />} />
                    <Route path="/contact" element={<Contact />} />
                    <Route path="/faq" element={<FAQ />} />
                    <Route path="/products" element={<Products />} />
                    <Route path="/products/:id" element={<ProductDetails />} />
                    <Route path="/combo-offers/:id" element={<ComboOfferDetails />} />
                    <Route path="/reviews" element={<Reviews />} />
                    <Route element={<CustomerOnlyRoute />}>
                        <Route path="/cart" element={<Cart />} />
                    </Route>
                    <Route path="/forgot-password" element={<ForgotPassword />} />
                    {/* Guest Routes */}
                    <Route element={<GuestRoute />}>
                        <Route path="/login" element={<Login />} />
                        <Route path="/register" element={<Register />} />
                        <Route path="/verify-otp" element={<VerifyOTP />} />
                    </Route>

                    {/* Protected Customer Routes */}
                    <Route element={<ProtectedRoute />}>
                        <Route path="/profile" element={<Profile />} />
                        <Route path="/wishlist" element={<Wishlist />} />
                        <Route path="/wallet" element={<Wallet />} />
                        <Route path="/checkout" element={<Checkout />} />
                        <Route path="/orders" element={<Orders />} />
                        <Route path="/orders/:id" element={<OrderConfirmation />} />
                        <Route path="/order-success/:orderId" element={<OrderSuccess />} />
                        <Route path="/payment-status/:orderId" element={<PaymentStatus />} />
                    </Route>
                    <Route element={<AdminRoute />}>
                        <Route path="/admin" element={<AdminLayout />}>
                            <Route index element={<AdminDashboard />} />
                            <Route path="inventory" element={<AdminInventory />} />
                            <Route path="combo-offers" element={<AdminComboOffers />} />
                            <Route path="products/new" element={<AddProduct />} />
                            <Route path="products/:productId/edit" element={<AddProduct />} />
                            <Route path="categories" element={<AdminCategories />} />
                            <Route path="coupons" element={<AdminCoupons />} />
                            <Route path="customers" element={<AdminCustomers />} />
                            <Route path="wallets" element={<AdminWallets />} />
                            <Route path="orders" element={<AdminOrders />} />
                            <Route path="returns" element={<AdminReturns />} />
                            <Route path="reviews" element={<AdminReviews />} />
                            <Route path="contact-messages" element={<AdminContactMessages />} />
                            <Route path="faqs" element={<AdminFAQs />} />
                        </Route>
                    </Route>
                </Routes>
        {!isAdminArea && <Footer />}
    </>;
}

function App() {
    return (
        <AuthProvider>
            <BrowserRouter>
                <NotificationProvider>
                    <WishlistProvider>
                        <CartProvider>
                            <AppRoutes />
                        </CartProvider>
                    </WishlistProvider>
                </NotificationProvider>
            </BrowserRouter>
        </AuthProvider>
    );
}
export default App;
