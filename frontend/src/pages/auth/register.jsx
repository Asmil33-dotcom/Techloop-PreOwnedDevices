import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useNotifications } from '../../context/NotificationContext';
import { useAuth } from '../../context/useAuth';
import api from '../../services/api';
import PasswordInput from '../../components/PasswordInput';
import GoogleSignInButton from '../../components/GoogleSignInButton';
import { getEmailValidationError, getPasswordValidationError } from './validation';

function getErrorMessage(error) {
    const data = error.response?.data;
    if (data && typeof data === 'object') {
        return Object.entries(data)
            .flatMap(([field, messages]) => {
                const text = Array.isArray(messages) ? messages.join(' ') : String(messages);
                return field === 'non_field_errors' || field === 'detail'
                    ? [text]
                    : [`${field}: ${text}`];
            })
            .join(' ');
    }
    if (error.request) return 'We couldn’t reach the server. Check your connection and try again.';
    return 'We couldn’t create your account. Please try again.';
}

function Register() {
    const navigate = useNavigate();
    const { notify } = useNotifications();
    const { loginWithGoogle } = useAuth();
    const [formData, setFormData] = useState({
        username: '',
        email: '',
        password: '',
        confirm_password: ''
    });

    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    function handleChange(e) {
        setFormData((current) => ({ ...current, [e.target.name]: e.target.value }));
        setError('');
    }

    async function handleSubmit(e) {
        e.preventDefault();
        setError('');

        const username = formData.username.trim();
        const email = formData.email.trim();

        if (username.length > 150) {
            setError('Usernames can be up to 150 characters.');
            return;
        }

        if (username.length < 3) {
            setError('Enter a username with at least 3 characters.');
            return;
        }

        if (!/\p{L}/u.test(username)) {
            setError('Include at least one letter in your username.');
            return;
        }

        if (!/^[\p{L}\p{N}_@.+-]+$/u.test(username)) {
            setError('Enter a valid username. This value may contain only letters, numbers, and @/./+/-/_ characters.');
            return;
        }

        const emailError = getEmailValidationError(email);
        if (emailError) {
            setError(emailError);
            return;
        }

        const passwordError = getPasswordValidationError(formData.password);
        if (passwordError) {
            setError(passwordError);
            return;
        }

        if (formData.password !== formData.confirm_password) {
            setError('The passwords don’t match.');
            return;
        }

        try {
            setLoading(true);
            await api.post('accounts/register/', {
                ...formData,
                username,
                email
            });

            sessionStorage.setItem('verification_email', email);
            sessionStorage.setItem('otp_resend_after', String(Date.now() + 60000));
            notify('Account created. Check your email to verify it.');
            navigate('/verify-otp');
        } catch (requestError) {
            setError(getErrorMessage(requestError));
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
            navigate(user.role === 'admin' ? '/admin' : '/profile', { replace: true });
        } catch (requestError) {
            setError(getErrorMessage(requestError));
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
            <h2>Create your account</h2>
            <p className="auth-intro">Create an account to save your details and shop pre-owned tech.</p>

            <form className="auth-form" onSubmit={handleSubmit} noValidate>
                <label htmlFor="register-name">Username</label>
                <input
                    id="register-name"
                    type="text"
                    name="username"
                    placeholder="Choose a username"
                    value={formData.username}
                    onChange={handleChange}
                    required
                    minLength={3}
                    maxLength={150}
                    autoComplete="username"
                    aria-invalid={Boolean(error)}
                />

                <label htmlFor="register-email">Email address</label>
                <input
                    id="register-email"
                    type="email"
                    name="email"
                    placeholder="you@example.com"
                    value={formData.email}
                    onChange={handleChange}
                    required
                    minLength={5}
                    maxLength={254}
                    autoComplete="email"
                    aria-invalid={Boolean(error)}
                />

                <label htmlFor="register-password">Password</label>
                <PasswordInput
                    id="register-password"
                    name="password"
                    placeholder="At least 8 characters"
                    value={formData.password}
                    onChange={handleChange}
                    required
                    minLength={8}
                    autoComplete="new-password"
                />

                <label htmlFor="register-confirm-password">Confirm password</label>
                <PasswordInput
                    id="register-confirm-password"
                    name="confirm_password"
                    placeholder="Re-enter your password"
                    value={formData.confirm_password}
                    onChange={handleChange}
                    required
                    autoComplete="new-password"
                />

                {error && (
                    <p className="auth-error" role="alert">{error}</p>
                )}

                <button type="submit" disabled={loading}>
                    {loading ? 'Creating account…' : 'Create account'}
                </button>
            </form>

            <GoogleSignInButton
                onCode={handleGoogleAuthorizationCode}
                onError={handleGoogleSignInError}
                disabled={loading}
            />

            <p className="auth-switch">Already have an account? <Link to="/login">Log in</Link></p>
        </div>
    );
}

export default Register;
