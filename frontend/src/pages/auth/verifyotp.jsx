import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../services/api';
import { useNotifications } from '../../context/NotificationContext';

function getErrorMessage(error, fallback) {
    const data = error.response?.data;
    if (typeof data === 'string') return data;
    if (data && typeof data === 'object') {
        const messages = Object.values(data).flat().filter(Boolean);
        if (messages.length) return messages.join(' ');
    }
    return fallback;
}

function VerifyOTP() {
    const navigate = useNavigate();
    const { notify } = useNotifications();
    const email = sessionStorage.getItem('verification_email');

    const [otp, setOtp] = useState('');
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [isVerifying, setIsVerifying] = useState(false);
    const [isResending, setIsResending] = useState(false);
    const [resendSeconds, setResendSeconds] = useState(() => {
        const deadline = Number(sessionStorage.getItem('otp_resend_after'));
        return Number.isFinite(deadline)
            ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
            : 0;
    });

    useEffect(() => {
        const timer = setInterval(() => {
            const deadline = Number(sessionStorage.getItem('otp_resend_after'));
            setResendSeconds(Number.isFinite(deadline)
                ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
                : 0);
        }, 1000);
        return () => clearInterval(timer);
    }, []);

    async function handleVerify(event) {
        event.preventDefault();
        setError('');
        setMessage('');

        if (!/^\d{6}$/.test(otp)) {
            setError('Enter the 6-digit code from your email.');
            return;
        }

        setIsVerifying(true);
        try {
            const response = await api.post('accounts/verify-otp/', {
                email,
                otp,
                purpose: 'email_verification'
            });
            sessionStorage.removeItem('verification_email');
            sessionStorage.removeItem('otp_resend_after');
            notify(response.data.message || 'Email verified. You can now sign in.');
            navigate('/login', { replace: true });
        } catch (requestError) {
            setError(getErrorMessage(requestError, 'We couldn’t verify this code. Please try again.'));
        } finally {
            setIsVerifying(false);
        }
    }

    async function handleResend() {
        if (resendSeconds > 0 || isResending) return;

        setError('');
        setMessage('');
        setIsResending(true);
        try {
            const response = await api.post('accounts/send-otp/', {
                email,
                purpose: 'email_verification'
            });
            const deadline = Date.now() + 60000;
            sessionStorage.setItem('otp_resend_after', String(deadline));
            setResendSeconds(60);
            setOtp('');
            setMessage(response.data.message || 'A new verification code has been sent.');
        } catch (requestError) {
            setError(getErrorMessage(requestError, 'We couldn’t send a new code. Please try again.'));
        } finally {
            setIsResending(false);
        }
    }

    if (!email) {
        return (
            <main className="auth-container auth-card">
                <p className="auth-eyebrow">ACCOUNT VERIFICATION</p>
                <h2>Verification session expired</h2>
                <p className="auth-intro">Create an account to get a new verification code.</p>
                <div className="auth-verification-links">
                    <Link className="auth-verification-primary" to="/register">Create an account</Link>
                    <Link className="auth-verification-secondary" to="/login">Go to login</Link>
                </div>
            </main>
        );
    }

    return (
        <main className="auth-container auth-card">
            <p className="auth-eyebrow">ACCOUNT VERIFICATION</p>
            <h2>Verify your email</h2>
            <p className="auth-intro">Enter the 6-digit code we sent to your email.</p>
            <p className="auth-verification-email">{email}</p>
            <p className="auth-field-hint">The code expires in 5 minutes.</p>

            <form onSubmit={handleVerify} noValidate>
                <label htmlFor="verification-code">Verification code</label>
                <input
                    id="verification-code"
                    type="text"
                    value={otp}
                    onChange={(event) => {
                        setOtp(event.target.value.replace(/\D/g, '').slice(0, 6));
                        setError('');
                    }}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    minLength={6}
                    maxLength={6}
                    pattern="[0-9]{6}"
                    placeholder="Enter 6-digit code"
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? 'verification-error' : undefined}
                    required
                    disabled={isVerifying}
                />

                {error && <p id="verification-error" className="auth-error" role="alert">{error}</p>}
                {message && <p className="auth-success" role="status">{message}</p>}

                <button type="submit" disabled={isVerifying}>
                    {isVerifying ? 'Verifying…' : 'Verify code'}
                </button>
            </form>

            <div className="auth-resend">
                <span>Didn’t get the email?</span>
                <button
                    type="button"
                    onClick={handleResend}
                    disabled={isVerifying || isResending || resendSeconds > 0}
                >
                    {isResending
                        ? 'Sending…'
                        : resendSeconds > 0
                            ? `Resend code in ${resendSeconds}s`
                            : 'Resend code'}
                </button>
            </div>
            <p className="auth-switch">Already verified? <Link to="/login">Sign in</Link></p>
        </main>
    );
}

export default VerifyOTP;
