import { useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { Link, useNavigate } from 'react-router-dom';
import { useNotifications } from '../../context/NotificationContext';
import PasswordInput from '../../components/PasswordInput';
import GoogleSignInButton from '../../components/GoogleSignInButton';
import { getEmailValidationError } from './validation';

function getErrorMessage(error) {
    const data = error.response?.data;
    if (typeof data === 'string') return data;
    if (data && typeof data === 'object') {
        const messages = Object.values(data).flat().filter(Boolean);
        if (messages.length) return messages.join(' ');
    }
    if (error.request) return 'We couldn’t reach the server. Check your connection and try again.';
    return 'We couldn’t sign you in. Please try again.';
}

function Login() {
    const { login, loginWithGoogle } = useAuth();
    const { notify } = useNotifications();
    const navigate = useNavigate();


    const [formData, setFormData] = useState({
        email: '',
        password: ''
    });

    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    function handleChange(e) {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
        setError('');
    }

    async function handleSubmit(e) {
        e.preventDefault();

        setError('');

        const email = formData.email.trim();
        const emailError = getEmailValidationError(email);
        if (emailError) {
            setError(emailError);
            return;
        }

        if (!formData.password) {
            setError('Enter your password.');
            return;
        }

        try {
            setLoading(true);

            const user = await login(email, formData.password);
            notify('You’re signed in.');
            const isAdmin = user.role === 'admin' || user.is_staff;
            navigate(isAdmin ? '/admin' : '/', { replace: true });

        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }

    async function handleGoogleAuthorizationCode(code) {
        setError('');

        try {
            setLoading(true);
            const user = await loginWithGoogle(code);
            notify('You’re signed in with Google.');
            const isAdmin = user.role === 'admin' || user.is_staff;
            navigate(isAdmin ? '/admin' : '/', { replace: true });
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }

    function handleGoogleSignInError(message) {
        setError(message);
    }

    return (
        <div className="auth-container auth-card">

            <p className="auth-eyebrow">TECHLOOP ACCOUNT</p>
            <h2>Welcome back</h2>
            <p className="auth-intro">Sign in to shop and manage your account.</p>

            <form className="auth-form" onSubmit={handleSubmit} noValidate>

                <label htmlFor="login-email">Email address</label>
                <input
                    id="login-email"
                    type="email"
                    name="email"
                    placeholder="you@example.com"
                    value={formData.email}
                    onChange={handleChange}
                    required
                    minLength={5}
                    maxLength={254}
                    aria-invalid={Boolean(error)}
                />

                <label htmlFor="login-password">Password</label>
                <PasswordInput
                    id="login-password"
                    name="password"
                    placeholder="Your password"
                    value={formData.password}
                    onChange={handleChange}
                    required
                />

                <Link
                    className="auth-forgot-password"
                    to="/forgot-password"
                    state={{ email: formData.email }}
                >
                    Forgot password?
                </Link>

                {error && (
                    <p className="auth-error" role="alert">
                        {error}
                    </p>
                )}

                <button type="submit" disabled={loading}>
                    {loading ? 'Signing in…' : 'Sign in'}
                </button>

            </form>

            <GoogleSignInButton
                onCode={handleGoogleAuthorizationCode}
                onError={handleGoogleSignInError}
                disabled={loading}
            />

            <p className="auth-switch">New to TechLoop? <Link to="/register">Create an account</Link></p>

        </div>
    );
}

export default Login;
