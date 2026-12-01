import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import { useNotifications } from '../../context/NotificationContext';
import api from '../../services/api';
import AddressManager from './AddressManager';
import ProductImageEditor from '../../components/admin/ProductImageEditor';
import './Profile.css';

function getMessage(error, fallback) {
    const data = error.response?.data;
    return data?.message
        || (data && typeof data === 'object'
            ? Object.values(data).flat().join(' ')
            : fallback)
        || fallback;
}

function Profile() {
    const { logout, updateUser } = useAuth();
    const { notify } = useNotifications();
    const navigate = useNavigate();
    const imageInput = useRef(null);
    const activePreviewUrl = useRef('');
    const [account, setAccount] = useState({ email: '', phone: '' });
    const [profile, setProfile] = useState({ full_name: '', image: '', image_url: '' });
    const [editingPhoto, setEditingPhoto] = useState(null);
    const [notice, setNotice] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    useEffect(() => () => {
        if (activePreviewUrl.current) {
            URL.revokeObjectURL(activePreviewUrl.current);
        }
    }, []);

    useEffect(() => {
        async function loadProfile() {
            try {
                const accountResponse = await api.get('accounts/me/');
                setAccount(accountResponse.data);

                try {
                    const profileResponse = await api.get('profiles/me/');
                    setProfile(profileResponse.data);
                } catch (profileError) {
                    if (profileError.response?.status !== 400) throw profileError;
                    const response = await api.post('profiles/', {
                        full_name: accountResponse.data.username,
                        image_url: ''
                    });
                    setProfile(response.data);
                }
            } catch (loadError) {
                setError(getMessage(loadError, 'We couldn’t load your profile.'));
            } finally {
                setLoading(false);
            }
        }

        loadProfile();
    }, []);

    function showNotice(message) {
        setNotice(message);
        setError('');
    }

    async function handleProfileSave(event) {
        event.preventDefault();
        setSaving(true);
        setError('');

        const phoneNumber = (account.phone || '').trim();
        if (phoneNumber && !/^\d{10,15}$/.test(phoneNumber)) {
            setError('Enter a phone number with 10 to 15 digits.');
            setSaving(false);
            return;
        }

        try {
            const [accountResponse, profileResponse] = await Promise.all([
                api.patch('accounts/me/', { phone: account.phone }),
                api.patch('profiles/me/', { full_name: profile.full_name })
            ]);
            setAccount(accountResponse.data);
            setProfile(profileResponse.data);
            updateUser(accountResponse.data);
            showNotice('Your details have been updated.');
        } catch (saveError) {
            setError(getMessage(saveError, 'We couldn’t save your details.'));
        } finally {
            setSaving(false);
        }
    }

    function handleImageChange(event) {
        const file = event.target.files?.[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            setError('Choose an image file.');
            return;
        }

        if (activePreviewUrl.current) {
            URL.revokeObjectURL(activePreviewUrl.current);
        }

        const previewUrl = URL.createObjectURL(file);
        activePreviewUrl.current = previewUrl;
        setEditingPhoto({ file, previewUrl });
        event.target.value = '';
    }

    async function handleEditCurrentPhoto() {
        if (!profileImage) return;

        setSaving(true);
        setError('');
        try {
            // Fetch the existing profile photo blob so user can crop/rotate it
            const response = await fetch(profileImage);
            const blob = await response.blob();
            const fileName = 'current-profile-photo.jpg';
            const file = new File([blob], fileName, { type: blob.type || 'image/jpeg' });

            if (activePreviewUrl.current) {
                URL.revokeObjectURL(activePreviewUrl.current);
            }
            const previewUrl = URL.createObjectURL(file);
            activePreviewUrl.current = previewUrl;
            setEditingPhoto({ file, previewUrl });
        } catch (fetchError) {
            console.error('Failed to load current photo into editor:', fetchError);
            setError('Could not open current photo for editing. Please pick a new photo from your device.');
        } finally {
            setSaving(false);
        }
    }

    async function handleSaveEditedPhoto(editedFile) {
        setSaving(true);
        setError('');
        try {
            const formData = new FormData();
            formData.append('image', editedFile);
            const response = await api.patch('profiles/me/', formData);
            setProfile(response.data);
            showNotice('Profile photo updated.');
            notify('Profile photo updated successfully.');

            if (activePreviewUrl.current) {
                URL.revokeObjectURL(activePreviewUrl.current);
                activePreviewUrl.current = '';
            }
            setEditingPhoto(null);
        } catch (uploadError) {
            setError(getMessage(uploadError, 'We couldn’t upload your profile photo.'));
            notify('Failed to save profile photo.', 'error');
        } finally {
            setSaving(false);
        }
    }

    function handleCancelEditor() {
        if (activePreviewUrl.current) {
            URL.revokeObjectURL(activePreviewUrl.current);
            activePreviewUrl.current = '';
        }
        setEditingPhoto(null);
    }

    function handleLogout() {
        logout();
        navigate('/login');
    }

    const profileImage = profile.image || profile.image_url;
    const initials = (profile.full_name || 'U')
        .split(' ')
        .map((word) => word[0])
        .slice(0, 2)
        .join('')
        .toUpperCase();

    if (loading) {
        return <main className="profile-page"><p className="profile-status">Loading your account…</p></main>;
    }

    return (
        <main className="profile-page">
            <header className="profile-heading">
                <div>
                    <p className="profile-kicker">MY ACCOUNT</p>
                    <h1>Personal information</h1>
                    <p>Update your account and delivery details.</p>
                </div>
                <button type="button" className="profile-logout" onClick={handleLogout}>
                    Log out
                </button>
            </header>
            {notice && <p className="profile-notice" role="status">{notice}</p>}
            {error && <p className="profile-error" role="alert">{error}</p>}

            <div className="profile-layout">
                <aside className="profile-sidebar">
                    <p className="profile-sidebar-label">MAIN MENU</p>
                    <a className="profile-sidebar-link active" href="#personal-details">
                        Personal information
                    </a>
                    <Link className="profile-sidebar-link" to="/orders">My orders</Link>
                    <Link className="profile-sidebar-link" to="/wallet">My wallet</Link>
                    <Link className="profile-sidebar-link" to="/wishlist">Wishlist</Link>
                    <Link className="profile-sidebar-link" to="/cart">Cart</Link>
                    <button
                        type="button"
                        className="profile-sidebar-link profile-sidebar-logout"
                        onClick={handleLogout}
                    >
                        Log out
                    </button>
                </aside>
                <section className="profile-content">
                    <form id="personal-details" className="profile-form" onSubmit={handleProfileSave}>
                        <div className="section-title">
                            <h2>Your details</h2>
                            <p>Keep your details up to date for checkout.</p>
                        </div>
                        <div className="avatar-editor">
                            <button
                                type="button"
                                className="avatar-upload"
                                onClick={() => imageInput.current?.click()}
                                aria-label="Change profile photo"
                            >
                                {profileImage
                                    ? <img src={profileImage} alt="Your profile" />
                                    : <span>{initials}</span>}
                                <b>Change</b>
                            </button>
                            <input
                                ref={imageInput}
                                className="visually-hidden"
                                type="file"
                                accept="image/*"
                                onChange={handleImageChange}
                            />
                            <div>
                                <strong>Profile photo</strong>
                                <p>Select or edit a photo from your device.</p>
                                <div className="avatar-actions">
                                    <button
                                        type="button"
                                        className="avatar-action-button"
                                        onClick={() => imageInput.current?.click()}
                                        disabled={saving}
                                    >
                                        Upload new
                                    </button>
                                    {profileImage && (
                                        <button
                                            type="button"
                                            className="avatar-action-button"
                                            onClick={handleEditCurrentPhoto}
                                            disabled={saving}
                                        >
                                            Edit photo
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                        <div className="form-grid">
                            <label>
                                Full name
                                <input
                                    required
                                    value={profile.full_name}
                                    onChange={(event) => setProfile({
                                        ...profile,
                                        full_name: event.target.value
                                    })}
                                />
                            </label>
                            <label>Email address<input value={account.email} disabled /></label>
                            <label>
                                Phone number
                                <input
                                    type="tel"
                                    inputMode="numeric"
                                    pattern="[0-9]{10,15}"
                                    maxLength="15"
                                    placeholder="Enter number"
                                    value={account.phone || ''}
                                    onChange={(event) => setAccount({
                                        ...account,
                                        phone: event.target.value.replace(/\D/g, '')
                                    })}
                                />
                            </label>
                        </div>
                        <button className="profile-primary" disabled={saving}>
                            {saving ? 'Saving…' : 'Save changes'}
                        </button>
                    </form>

                    <div id="reset-password" className="password-reset-card">
                        <div>
                            <h2>Forgot your password?</h2>
                            <p>We’ll email you a code to reset it.</p>
                        </div>
                        <Link to="/forgot-password" state={{ email: account.email }}>
                            Reset password
                        </Link>
                    </div>

                    <section className="account-shortcuts" aria-label="Account shortcuts">
                        <Link to="/orders"><strong>My orders</strong><span>View order status and receipts</span></Link>
                        <Link to="/wishlist"><strong>Wishlist</strong><span>See products you saved for later</span></Link>
                        <Link to="/cart"><strong>Cart</strong><span>Review items ready for checkout</span></Link>
                    </section>

                    <AddressManager
                        saving={saving}
                        setSaving={setSaving}
                        setError={setError}
                        showNotice={showNotice}
                    />
                </section>
            </div>

            {editingPhoto && (
                <ProductImageEditor
                    file={editingPhoto.file}
                    previewUrl={editingPhoto.previewUrl}
                    title="Crop & edit profile photo"
                    subtitle="Crop, zoom, rotate, and adjust before saving."
                    initialPreset="square"
                    circularCrop={true}
                    onSave={handleSaveEditedPhoto}
                    onCancel={handleCancelEditor}
                />
            )}
        </main>
    );
}

export default Profile;
