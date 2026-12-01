import { useEffect, useRef, useState } from 'react';
import './GoogleSignInButton.css';

let identityServicesPromise;

function loadGoogleIdentityServices() {
    if (window.google?.accounts?.id) {
        return Promise.resolve(window.google);
    }

    if (!identityServicesPromise) {
        identityServicesPromise = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://accounts.google.com/gsi/client';
            script.async = true;
            script.defer = true;
            script.onload = () => {
                if (window.google?.accounts?.id) {
                    resolve(window.google);
                } else {
                    reject(new Error('Google Identity Services did not initialize.'));
                }
            };
            script.onerror = () => reject(new Error('Google Identity Services failed to load.'));
            document.head.appendChild(script);
        }).catch((error) => {
            identityServicesPromise = undefined;
            throw error;
        });
    }

    return identityServicesPromise;
}

function GoogleSignInButton({ onCode, onError, disabled = false }) {
    const codeClientRef = useRef(null);
    const onCodeRef = useRef(onCode);
    const onErrorRef = useRef(onError);
    const [status, setStatus] = useState(
        import.meta.env.VITE_GOOGLE_CLIENT_ID ? 'loading' : 'unconfigured'
    );

    useEffect(() => {
        onCodeRef.current = onCode;
        onErrorRef.current = onError;
    }, [onCode, onError]);

    useEffect(() => {
        const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
        if (!clientId) return undefined;

        let cancelled = false;
        loadGoogleIdentityServices()
            .then((google) => {
                if (cancelled) return;

                codeClientRef.current = google.accounts.oauth2.initCodeClient({
                    client_id: clientId,
                    scope: 'openid email profile',
                    ux_mode: 'popup',
                    callback: (response) => {
                        if (typeof response?.code === 'string') {
                            onCodeRef.current(response.code);
                        } else {
                            onErrorRef.current(
                                response?.error_description ||
                                'Google sign-in didn’t complete. Please try again.'
                            );
                        }
                    }
                });
                setStatus('ready');
            })
            .catch(() => {
                if (!cancelled) setStatus('error');
            });

        return () => {
            cancelled = true;
        };
    }, []);

    function handleClick() {
        codeClientRef.current?.requestCode();
    }

    return (
        <div className={`google-signin-section${disabled ? ' is-disabled' : ''}`}>
            <div className="google-signin-divider"><span>or</span></div>
            {status === 'ready' ? (
                <button
                    className="google-signin-button"
                    type="button"
                    onClick={handleClick}
                    disabled={disabled}
                >
                    <span className="google-signin-mark" aria-hidden="true">G</span>
                    Continue with Google
                </button>
            ) : (
                <button className="google-signin-fallback" type="button" disabled>
                    Continue with Google
                </button>
            )}
            {status === 'unconfigured' && (
                <p className="google-signin-message" role="status">
                    Google sign-in isn’t configured yet.
                </p>
            )}
            {status === 'error' && (
                <p className="google-signin-message" role="status">
                    Google sign-in couldn’t load. Please use email and password.
                </p>
            )}
        </div>
    );
}

export default GoogleSignInButton;
