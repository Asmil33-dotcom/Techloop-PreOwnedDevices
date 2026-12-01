import { useEffect, useState } from 'react';
import { useNotifications } from '../../context/NotificationContext';
import api from '../../services/api';

const emptyAddress = {
    full_name: '',
    phone: '',
    address_line1: '',
    address_line2: '',
    landmark: '',
    city: '',
    district: '',
    state: '',
    pincode: '',
    address_type: 'home',
    is_default: false
};

function getMessage(error, fallback) {
    const data = error.response?.data;
    return data?.message
        || (data && typeof data === 'object'
            ? Object.values(data).flat().join(' ')
            : fallback)
        || fallback;
}

function asList(data) {
    return Array.isArray(data) ? data : data?.results || [];
}

function AddressManager({ saving, setSaving, setError, showNotice }) {
    const { confirm } = useNotifications();
    const [addresses, setAddresses] = useState([]);
    const [address, setAddress] = useState(emptyAddress);
    const [editingAddressId, setEditingAddressId] = useState(null);
    const [loading, setLoading] = useState(true);

    async function refreshAddresses() {
        const response = await api.get('addresses/');
        setAddresses(asList(response.data));
    }

    useEffect(() => {
        let isCurrent = true;
        api.get('addresses/')
            .then((response) => {
                if (isCurrent) setAddresses(asList(response.data));
            })
            .catch((loadError) => {
                if (isCurrent) setError(getMessage(loadError, 'We couldn’t load your saved addresses.'));
            })
            .finally(() => {
                if (isCurrent) setLoading(false);
            });
        return () => {
            isCurrent = false;
        };
    }, [setError]);

    async function handleAddressSave(event) {
        event.preventDefault();
        setSaving(true);
        setError('');
        try {
            if (editingAddressId) await api.patch(`addresses/${editingAddressId}/`, address);
            else await api.post('addresses/', address);
            await refreshAddresses();
            setAddress(emptyAddress);
            setEditingAddressId(null);
            showNotice('Address saved.');
        } catch (saveError) {
            setError(getMessage(saveError, 'We couldn’t save the address.'));
        } finally {
            setSaving(false);
        }
    }

    async function handleSetDefault(addressId) {
        try {
            await api.patch(`addresses/${addressId}/set-default/`);
            await refreshAddresses();
            showNotice('Default address updated.');
        } catch (updateError) {
            setError(getMessage(updateError, 'We couldn’t update the default address.'));
        }
    }

    async function handleDelete(addressId) {
        const shouldRemove = await confirm({
            title: 'Remove saved address?',
            message: 'This will permanently remove the saved address.',
            confirmLabel: 'Remove address',
            danger: true
        });
        if (!shouldRemove) return;

        try {
            await api.delete(`addresses/${addressId}/`);
            await refreshAddresses();
            showNotice('Address removed.');
        } catch (deleteError) {
            setError(getMessage(deleteError, 'We couldn’t remove the address.'));
        }
    }

    function updateAddressField(name, value) {
        setAddress((current) => ({ ...current, [name]: value }));
    }

    return (
        <section id="saved-addresses" className="address-section">
            <div className="section-title">
                <h2>Saved addresses</h2>
                <p>Add and manage your delivery addresses.</p>
            </div>
            <div className="address-list">
                {loading ? (
                    <p className="empty-addresses" role="status">Loading saved addresses…</p>
                ) : addresses.length ? addresses.map((item) => (
                    <article className="address-card" key={item.id}>
                        <div>
                            <span className="address-type">{item.address_type}</span>
                            {item.is_default && <span className="default-tag">Default</span>}
                            <h3>{item.full_name}</h3>
                            <p>
                                {item.address_line1}
                                {item.address_line2 && `, ${item.address_line2}`}
                                <br />
                                {item.city}, {item.district}, {item.state} {item.pincode}
                                <br />
                                {item.phone}
                            </p>
                        </div>
                        <div className="address-actions">
                            <button
                                type="button"
                                onClick={() => {
                                    setAddress({ ...emptyAddress, ...item });
                                    setEditingAddressId(item.id);
                                }}
                            >
                                Edit
                            </button>
                            {!item.is_default && (
                                <button type="button" onClick={() => handleSetDefault(item.id)}>
                                    Set default
                                </button>
                            )}
                            <button
                                type="button"
                                className="danger-action"
                                onClick={() => handleDelete(item.id)}
                            >
                                Remove
                            </button>
                        </div>
                    </article>
                )) : (
                    <p className="empty-addresses">
                        No saved addresses yet. Add one to speed up checkout.
                    </p>
                )}
            </div>

            <form className="profile-form address-form" onSubmit={handleAddressSave}>
                <div className="section-title">
                    <h2>{editingAddressId ? 'Edit address' : 'Add a new address'}</h2>
                </div>
                <div className="form-grid">
                    <label>
                        Full name
                        <input
                            required
                            value={address.full_name}
                            onChange={(event) => updateAddressField('full_name', event.target.value)}
                        />
                    </label>
                    <label>
                        Phone number
                        <input
                            required
                            value={address.phone}
                            onChange={(event) => updateAddressField(
                                'phone',
                                event.target.value.replace(/\D/g, '')
                            )}
                        />
                    </label>
                    <label className="form-full">
                        Address line 1
                        <input
                            required
                            value={address.address_line1}
                            onChange={(event) => updateAddressField(
                                'address_line1',
                                event.target.value
                            )}
                        />
                    </label>
                    <label className="form-full">
                        Address line 2 <em>Optional</em>
                        <input
                            value={address.address_line2 || ''}
                            onChange={(event) => updateAddressField(
                                'address_line2',
                                event.target.value
                            )}
                        />
                    </label>
                    <label>
                        City
                        <input
                            required
                            value={address.city}
                            onChange={(event) => updateAddressField('city', event.target.value)}
                        />
                    </label>
                    <label>
                        District
                        <input
                            required
                            value={address.district}
                            onChange={(event) => updateAddressField('district', event.target.value)}
                        />
                    </label>
                    <label>
                        State
                        <input
                            required
                            value={address.state}
                            onChange={(event) => updateAddressField('state', event.target.value)}
                        />
                    </label>
                    <label>
                        Pincode
                        <input
                            required
                            maxLength="6"
                            value={address.pincode}
                            onChange={(event) => updateAddressField('pincode', event.target.value)}
                        />
                    </label>
                    <label>
                        Address type
                        <select
                            value={address.address_type}
                            onChange={(event) => updateAddressField('address_type', event.target.value)}
                        >
                            <option value="home">Home</option>
                            <option value="work">Work</option>
                            <option value="other">Other</option>
                        </select>
                    </label>
                    <label className="check-label">
                        <input
                            type="checkbox"
                            checked={address.is_default}
                            onChange={(event) => updateAddressField(
                                'is_default',
                                event.target.checked
                            )}
                        />
                        {' '}Make this my default address
                    </label>
                </div>
                <div className="form-actions">
                    <button className="profile-primary" disabled={saving}>
                        {saving
                            ? 'Saving…'
                            : editingAddressId
                                ? 'Update address'
                                : 'Save address'}
                    </button>
                    {editingAddressId && (
                        <button
                            type="button"
                            className="profile-secondary"
                            onClick={() => {
                                setAddress(emptyAddress);
                                setEditingAddressId(null);
                            }}
                        >
                            Cancel
                        </button>
                    )}
                </div>
            </form>
        </section>
    );
}

export default AddressManager;
