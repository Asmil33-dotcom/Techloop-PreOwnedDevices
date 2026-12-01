import { useEffect, useState } from 'react';

/**
 * Returns a debounced copy of `value` that only updates after
 * the user has stopped changing it for `delay` milliseconds.
 *
 * Use for text inputs that trigger API calls to avoid a request
 * on every keystroke.
 *
 * @param {*}      value  The value to debounce (usually a string state)
 * @param {number} delay  Milliseconds to wait (default 400)
 */
export function useDebounce(value, delay = 400) {
    const [debouncedValue, setDebouncedValue] = useState(value);

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedValue(value), delay);
        return () => clearTimeout(timer);
    }, [value, delay]);

    return debouncedValue;
}
