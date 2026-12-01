export function getEmailValidationError(value) {
    const email = value.trim();

    if (!email) {
        return 'Enter your email address.';
    }

    if (email.length > 254) {
        return 'Email addresses can be up to 254 characters.';
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return 'Enter a valid email address.';
    }

    if (email.split('@')[0].length < 5) {
        return 'Use an email address with at least 5 characters before the @ sign.';
    }

    return '';
}

export function getPasswordValidationError(password) {
    if (password.length < 8) {
        return 'Choose a password with at least 8 characters.';
    }

    if (/^\p{Nd}+$/u.test(password)) {
        return 'This password is entirely numeric.';
    }

    return '';
}
