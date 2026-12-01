import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import api from '../../services/api';
import PasswordInput from '../../components/PasswordInput';
import { getEmailValidationError, getPasswordValidationError } from './validation';

function getErrorMessage(error, fallback) {
    const data = error.response?.data;
    if (typeof data === 'string') return data;
    if (data && typeof data === 'object') {
        const messages = Object.values(data).flat().filter(Boolean);
        if (messages.length) return messages.join(' ');
    }
    if (error.request) return 'We couldn’t reach the server. Check your connection and try again.';
    return fallback;
}

function ForgotPassword() {
    const navigate = useNavigate();
    const location = useLocation();
    const [email, setEmail] = useState(location.state?.email || '');
    const [otp, setOtp] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [otpSent, setOtpSent] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    async function handleSendCode(event) {
        event.preventDefault();
        const normalizedEmail = email.trim();
        const emailError = getEmailValidationError(normalizedEmail);
        if (emailError) {
            setError(emailError);
            return;
        }

        setEmail(normalizedEmail);
        setIsLoading(true);
        setError('');
        setMessage('');
        try {
            const response = await api.post('accounts/forgot-password/', { email: normalizedEmail });
            setMessage(response.data.message);
            setOtpSent(true);
        } catch (requestError) {
            setError(getErrorMessage(requestError, 'We couldn’t send a reset code.'));
        } finally {
            setIsLoading(false);
        }
    }

    async function handleResetPassword(event) {
        event.preventDefault();
        setError('');
        setMessage('');

        const passwordError = getPasswordValidationError(newPassword);
        if (passwordError) {
            setError(passwordError);
            return;
        }

        if (newPassword !== confirmPassword) {
            setError('The passwords don’t match.');
            return;
        }

        setIsLoading(true);
        try {
            const response = await api.post('accounts/reset-password/', {
                email,
                otp,
                new_password: newPassword,
                confirm_password: confirmPassword
            });
            setMessage(response.data.message);
            setTimeout(() => navigate('/login'), 1200);
        } catch (requestError) {
            setError(getErrorMessage(requestError, 'We couldn’t reset your password. Try again.'));
        } finally {
            setIsLoading(false);
        }
    }

    return (
        <main className="auth-container auth-card">
            <p className="auth-eyebrow">ACCOUNT RECOVERY</p>
            <h2>Reset your password</h2>
            <p className="auth-intro">
                {otpSent
                    ? 'Enter the code we emailed you and choose a new password.'
                    : 'We’ll email you a code to reset your password.'}
            </p>

            {!otpSent ? (
                <form onSubmit={handleSendCode} noValidate>
                    <label htmlFor="reset-email">Email address</label>
                    <input
                        id="reset-email"
                        required
                        type="email"
                        value={email}
                        minLength={5}
                        maxLength={254}
                        autoComplete="email"
                        aria-invalid={Boolean(error)}
                        onChange={(event) => { setEmail(event.target.value); setError(''); }}
                    />
                    {error && <p className="auth-error" role="alert">{error}</p>}
                    <button type="submit" disabled={isLoading}>{isLoading ? 'Sending…' : 'Send reset code'}</button>
                </form>
            ) : (
                <form onSubmit={handleResetPassword} noValidate>
                    <label htmlFor="reset-code">6-digit code</label>
                    <input
                        id="reset-code"
                        required
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        value={otp}
                        aria-invalid={Boolean(error)}
                        onChange={(event) => {
                            setOtp(event.target.value.replace(/\D/g, '').slice(0, 6));
                            setError('');
                        }}
                    />
                    <label htmlFor="new-password">New password</label>
                    <PasswordInput
                        id="new-password"
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(event) => {
                            setNewPassword(event.target.value);
                            setError('');
                        }}
                    />
                    <label htmlFor="confirm-password">Confirm new password</label>
                    <PasswordInput
                        id="confirm-password"
                        required
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(event) => {
                            setConfirmPassword(event.target.value);
                            setError('');
                        }}
                    />
                    {error && <p className="auth-error" role="alert">{error}</p>}
                    {message && <p className="auth-success" role="status">{message}</p>}
                    <button type="submit" disabled={isLoading || otp.length !== 6}>
                        {isLoading ? 'Resetting…' : 'Reset password'}
                    </button>
                </form>
            )}

            {!otpSent && message && <p className="auth-success" role="status">{message}</p>}
            <p className="auth-switch"><Link to="/login">Back to login</Link></p>
        </main>
    );
}

export default ForgotPassword;
