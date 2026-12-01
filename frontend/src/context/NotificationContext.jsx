import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import './notifications.css';

const NotificationContext = createContext(null);

export function NotificationProvider({ children }) {
    const [notifications, setNotifications] = useState([]);
    const [confirmation, setConfirmation] = useState(null);
    const notificationId = useRef(0);
    const timers = useRef(new Map());
    const exitTimers = useRef(new Map());
    const confirmationResolver = useRef(null);
    const confirmButton = useRef(null);

    const dismissNotification = useCallback((id) => {
        const timer = timers.current.get(id);
        if (timer) clearTimeout(timer);
        timers.current.delete(id);

        if (exitTimers.current.has(id)) return;

        setNotifications((current) => current.map((item) => (
            item.id === id ? { ...item, isExiting: true } : item
        )));
        exitTimers.current.set(id, setTimeout(() => {
            exitTimers.current.delete(id);
            setNotifications((current) => current.filter((item) => item.id !== id));
        }, 260));
    }, []);

    const notify = useCallback((message, type = 'success') => {
        const id = ++notificationId.current;
        setNotifications((current) => [...current, { id, message, type }]);
        timers.current.set(id, setTimeout(() => {
            dismissNotification(id);
        }, 4500));
    }, [dismissNotification]);

    const confirm = useCallback((options) => new Promise((resolve) => {
        confirmationResolver.current?.(false);
        confirmationResolver.current = resolve;
        setConfirmation({
            title: options.title || 'Please confirm',
            message: options.message,
            confirmLabel: options.confirmLabel || 'Continue',
            cancelLabel: options.cancelLabel || 'Cancel',
            danger: options.danger ?? false
        });
    }), []);

    const resolveConfirmation = useCallback((accepted) => {
        confirmationResolver.current?.(accepted);
        confirmationResolver.current = null;
        setConfirmation(null);
    }, []);

    useEffect(() => {
        if (confirmation) confirmButton.current?.focus();
    }, [confirmation]);

    useEffect(() => () => {
        timers.current.forEach((timer) => clearTimeout(timer));
        exitTimers.current.forEach((timer) => clearTimeout(timer));
        confirmationResolver.current?.(false);
    }, []);

    const value = { notify, confirm };

    return (
        <NotificationContext.Provider value={value}>
            {children}
            <div className="toast-stack" aria-live="polite" aria-relevant="additions">
                {notifications.map((item) => (
                    <div
                        className={`toast toast-${item.type}${item.isExiting ? ' is-exiting' : ''}`}
                        role={item.type === 'error' ? 'alert' : 'status'}
                        key={item.id}
                    >
                        <span className="toast-indicator" aria-hidden="true" />
                        <p>{item.message}</p>
                        <button
                            type="button"
                            className="toast-dismiss"
                            aria-label="Dismiss notification"
                            onClick={() => dismissNotification(item.id)}
                        >
                            ×
                        </button>
                    </div>
                ))}
            </div>
            {confirmation && (
                <div className="confirm-backdrop" onMouseDown={(event) => {
                    if (event.target === event.currentTarget) resolveConfirmation(false);
                }}>
                    <section
                        className="confirm-dialog"
                        role="alertdialog"
                        aria-modal="true"
                        aria-labelledby="confirm-title"
                        aria-describedby="confirm-message"
                    >
                        <h2 id="confirm-title">{confirmation.title}</h2>
                        <p id="confirm-message">{confirmation.message}</p>
                        <div className="confirm-actions">
                            <button type="button" className="confirm-cancel" onClick={() => resolveConfirmation(false)}>
                                {confirmation.cancelLabel}
                            </button>
                            <button
                                type="button"
                                ref={confirmButton}
                                className={confirmation.danger ? 'confirm-submit confirm-danger' : 'confirm-submit'}
                                onClick={() => resolveConfirmation(true)}
                            >
                                {confirmation.confirmLabel}
                            </button>
                        </div>
                    </section>
                </div>
            )}
        </NotificationContext.Provider>
    );
}

export function useNotifications() {
    const context = useContext(NotificationContext);
    if (!context) {
        throw new Error('useNotifications must be used within a NotificationProvider.');
    }
    return context;
}
