import { useState } from 'react';

function PasswordInput({ id, ...inputProps }) {
    const [isVisible, setIsVisible] = useState(false);

    return (
        <div className="auth-password-field">
            <input
                {...inputProps}
                id={id}
                type={isVisible ? 'text' : 'password'}
            />
            <button
                type="button"
                className="auth-password-toggle"
                aria-label={isVisible ? 'Hide password' : 'Show password'}
                aria-pressed={isVisible}
                onClick={() => setIsVisible((visible) => !visible)}
            >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                    {isVisible ? (
                        <>
                            <path d="M3 3l18 18" />
                            <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                            <path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a15.7 15.7 0 0 1-3.1 3.8" />
                            <path d="M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10.5 10.5 0 0 0 4-.8" />
                        </>
                    ) : (
                        <>
                            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
                            <circle cx="12" cy="12" r="3" />
                        </>
                    )}
                </svg>
            </button>
        </div>
    );
}

export default PasswordInput;
