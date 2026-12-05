import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../services/api';
import Pagination from '../../components/Pagination';
import { useNotifications } from '../../context/NotificationContext';
import ProductImageEditor from '../../components/admin/ProductImageEditor';

const emptyOffer = {
    title: '',
    description: '',
    original_price: '',
    offer_price: '',
    status: 'active'
};

function getErrorMessage(error, fallback) {
    const data = error.response?.data;
    if (data?.message) return data.message;
    if (data && typeof data === 'object') {
        return Object.values(data).flat().join(' ');
    }
    return fallback;
}

function getSaveErrorMessage(error) {
    const data = error.response?.data;
    const statusCode = error.response?.status;

    if (data?.message) {
        return Array.isArray(data.message) ? data.message.join(' ') : data.message;
    }
    if (data?.detail) return data.detail;
    if (data && typeof data === 'object') {
        const messages = Object.values(data).flat().filter(Boolean);
        if (messages.length) return messages.join(' ');
    }
    if (statusCode === 401) return 'Your login session expired. Please sign in again.';
    if (statusCode === 403) return 'Administrator access is required.';
    if (statusCode === 413) return 'One or more selected images are too large.';
    if (statusCode >= 500) return 'The server could not save the offer or upload its images.';
    if (!error.response) return 'Could not reach the server. Check your connection and try again.';
    return 'We couldn’t save this combo offer.';
}

function AdminComboOffers() {
    const { confirm } = useNotifications();
    const [offers, setOffers] = useState([]);
    const [offer, setOffer] = useState(emptyOffer);
    const [editingId, setEditingId] = useState(null);
    const [selectedImages, setSelectedImages] = useState([]);
    const [existingImages, setExistingImages] = useState([]);
    const [editingImageIndex, setEditingImageIndex] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');
    const [notice, setNotice] = useState('');
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(12);
    const [pagination, setPagination] = useState({ count: 0 });
    const imagePreviewUrls = useRef(new Set());

    useEffect(() => () => {
        imagePreviewUrls.current.forEach((previewUrl) => URL.revokeObjectURL(previewUrl));
        imagePreviewUrls.current.clear();
    }, []);

    const loadOffers = useCallback(async (pageNumber = page) => {
        setIsLoading(true);
        try {
            const response = await api.get('combo-offers/', {
                params: { admin_view: 'true', page: pageNumber, page_size: pageSize }
            });
            setOffers(Array.isArray(response.data) ? response.data : response.data.results || []);
            setPagination({ count: response.data?.count ?? (Array.isArray(response.data) ? response.data.length : response.data.results?.length || 0) });
            setErrorMessage('');
        } catch (error) {
            setErrorMessage(getErrorMessage(error, 'We couldn’t load combo offers.'));
        } finally {
            setIsLoading(false);
        }
    }, [page, pageSize]);

    useEffect(() => {
        loadOffers();
    }, [loadOffers]);

    function resetForm() {
        setOffer(emptyOffer);
        setEditingId(null);
        selectedImages.forEach((image) => {
            URL.revokeObjectURL(image.previewUrl);
            imagePreviewUrls.current.delete(image.previewUrl);
        });
        setSelectedImages([]);
        setExistingImages([]);
        setEditingImageIndex(null);
    }

    function handleImageSelection(event) {
        const selectedFiles = Array.from(event.target.files || []);
        const imageFiles = selectedFiles.filter((file) => file.type.startsWith('image/'));
        const newImages = imageFiles.map((file) => ({
            file,
            previewUrl: URL.createObjectURL(file),
        }));
        newImages.forEach((image) => imagePreviewUrls.current.add(image.previewUrl));
        setSelectedImages((currentImages) => [...currentImages, ...newImages]);
        event.target.value = '';
    }

    function handleRemoveSelectedImage(imageIndex) {
        const removedImage = selectedImages[imageIndex];
        if (removedImage) {
            URL.revokeObjectURL(removedImage.previewUrl);
            imagePreviewUrls.current.delete(removedImage.previewUrl);
        }
        setSelectedImages((currentImages) => currentImages.filter((_, index) => index !== imageIndex));
        setEditingImageIndex((currentIndex) => {
            if (currentIndex === imageIndex) return null;
            return currentIndex !== null && currentIndex > imageIndex
                ? currentIndex - 1
                : currentIndex;
        });
    }

    function handleSaveEditedImage(imageIndex, editedFile) {
        const previousImage = selectedImages[imageIndex];
        if (!previousImage) return;
        const previewUrl = URL.createObjectURL(editedFile);
        imagePreviewUrls.current.add(previewUrl);
        URL.revokeObjectURL(previousImage.previewUrl);
        imagePreviewUrls.current.delete(previousImage.previewUrl);
        setSelectedImages((currentImages) => currentImages.map((image, index) => (
            index === imageIndex ? { file: editedFile, previewUrl } : image
        )));
        setEditingImageIndex(null);
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setErrorMessage('');
        setNotice('');

        if (!offer.title?.trim()) {
            setErrorMessage('Please enter an offer title.');
            return;
        }
        if (offer.title.trim().length > 200) {
            setErrorMessage('Offer title cannot exceed 200 characters.');
            return;
        }
        if (!offer.description?.trim()) {
            setErrorMessage('Please enter an offer description.');
            return;
        }
        if (!offer.original_price || Number(offer.original_price) <= 0) {
            setErrorMessage('Please enter a valid original price greater than 0.');
            return;
        }
        if (!offer.offer_price || Number(offer.offer_price) <= 0) {
            setErrorMessage('Please enter a valid offer price greater than 0.');
            return;
        }
        if (Number(offer.offer_price) >= Number(offer.original_price)) {
            setErrorMessage('The offer price must be lower than the original price.');
            return;
        }

        for (const image of selectedImages) {
            if (image.file.size > 10 * 1024 * 1024) {
                setErrorMessage(`“${image.file.name}” is larger than 10 MB. Use Edit photo to prepare a smaller image.`);
                return;
            }

            const dimensions = await new Promise((resolve) => {
                const preview = new Image();
                preview.onload = () => resolve({
                    width: preview.naturalWidth,
                    height: preview.naturalHeight,
                });
                preview.onerror = () => resolve(null);
                preview.src = image.previewUrl;
            });

            if (dimensions && dimensions.width * dimensions.height > 40_000_000) {
                setErrorMessage(`“${image.file.name}” has dimensions that are too large. Use Edit photo to resize it below 40 megapixels.`);
                return;
            }
        }

        setIsSaving(true);

        const formData = new FormData();
        formData.append('title', offer.title.trim());
        formData.append('description', offer.description.trim());
        formData.append('original_price', offer.original_price);
        formData.append('offer_price', offer.offer_price);
        formData.append('status', offer.status);
        if (selectedImages.length > 0) {
            selectedImages.forEach((image) => formData.append('images', image.file));
        }

        try {
            if (editingId) {
                await api.patch(`combo-offers/${editingId}/`, formData);
                setNotice('Combo offer updated.');
            } else {
                await api.post('combo-offers/', formData);
                setNotice('Combo offer added.');
            }
            resetForm();
            setIsLoading(true);
            await loadOffers();
        } catch (error) {
            setErrorMessage(getSaveErrorMessage(error));
        } finally {
            setIsSaving(false);
        }
    }

    function handleEdit(selectedOffer) {
        setOffer({
            title: selectedOffer.title,
            description: selectedOffer.description,
            original_price: selectedOffer.original_price,
            offer_price: selectedOffer.offer_price,
            status: selectedOffer.status
        });
        setEditingId(selectedOffer.id);
        setSelectedImages([]);
        setExistingImages(Array.isArray(selectedOffer.images) ? selectedOffer.images : []);
        setErrorMessage('');
        setNotice('');
    }

    async function handleSetPrimaryExistingImage(imageId) {
        try {
            await api.patch(`combo-offers/${editingId}/images/${imageId}/`, { is_primary: true });
            setExistingImages((current) => current.map((image) => ({
                ...image,
                is_primary: image.id === imageId,
            })));
            const primaryImage = existingImages.find((image) => image.id === imageId);
            setNotice('Primary offer image updated.');
        } catch (error) {
            setErrorMessage(getErrorMessage(error, 'Couldn’t update the primary image.'));
        }
    }

    async function handleRemoveExistingImage(imageId) {
        const shouldDelete = await confirm({
            title: 'Delete photo?',
            message: 'Remove this photo from the combo offer?',
            confirmLabel: 'Delete photo',
            danger: true,
        });
        if (!shouldDelete) return;

        try {
            await api.delete(`combo-offers/${editingId}/images/${imageId}/`);
            setExistingImages((current) => {
                const remaining = current.filter((image) => image.id !== imageId);
                const wasPrimary = current.find((image) => image.id === imageId)?.is_primary;
                if (wasPrimary && remaining.length > 0) {
                    const nextImages = remaining.map((image, index) => ({
                        ...image,
                        is_primary: index === 0,
                    }));
                    return nextImages;
                }
                return remaining;
            });
            setNotice('Combo offer image deleted.');
        } catch (error) {
            setErrorMessage(getErrorMessage(error, 'We couldn’t delete this image.'));
        }
    }

    async function handleStatusChange(selectedOffer, status) {
        try {
            await api.patch(`combo-offers/${selectedOffer.id}/`, { status });
            setOffers((currentOffers) => currentOffers.map((item) => (
                item.id === selectedOffer.id ? { ...item, status } : item
            )));
            setErrorMessage('');
            setNotice('Combo offer status updated.');
        } catch (error) {
            setErrorMessage(getErrorMessage(error, 'We couldn’t update this combo offer.'));
        }
    }

    async function handleDelete(selectedOffer) {
        const shouldDelete = await confirm({
            title: 'Remove combo offer?',
            message: `Remove "${selectedOffer.title}"? This can’t be undone.`,
            confirmLabel: 'Remove offer',
            danger: true
        });
        if (!shouldDelete) return;

        try {
            await api.delete(`combo-offers/${selectedOffer.id}/`);
            if (editingId === selectedOffer.id) resetForm();
            setNotice('Combo offer removed.');
            setErrorMessage('');
            await loadOffers(offers.length === 1 && page > 1 ? page - 1 : page);
            if (offers.length === 1 && page > 1) setPage(page - 1);
        } catch (error) {
            setErrorMessage(getErrorMessage(error, 'We couldn’t remove this combo offer.'));
        }
    }

    return (
        <div className="admin-page">
            <div className="admin-page-heading">
                <div>
                    <h2>Combo offers</h2>
                    <p>Create standalone offers to feature on the home page.</p>
                </div>
                {editingId && (
                    <button type="button" className="admin-secondary-button" onClick={resetForm}>
                        Back to add offer
                    </button>
                )}
            </div>

            {notice && <p className="admin-notice" role="status">{notice}</p>}
            {errorMessage && <p className="admin-error" role="alert">{errorMessage}</p>}

            <form className="admin-card admin-category-form" onSubmit={handleSubmit}>
                <h2>{editingId ? 'Edit combo offer' : 'Add combo offer'}</h2>
                <div className="admin-form-grid">
                    <label>
                        Offer title
                        <input
                            required
                            maxLength="200"
                            value={offer.title}
                            onChange={(event) => setOffer({ ...offer, title: event.target.value })}
                        />
                    </label>
                    <label>
                        Original price (₹)
                        <input
                            required
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={offer.original_price}
                            onChange={(event) => setOffer({ ...offer, original_price: event.target.value })}
                        />
                    </label>
                    <label>
                        Offer price (₹)
                        <input
                            required
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={offer.offer_price}
                            onChange={(event) => setOffer({ ...offer, offer_price: event.target.value })}
                        />
                    </label>
                    <label className="admin-form-full">
                        Description
                        <textarea
                            required
                            rows="3"
                            value={offer.description}
                            onChange={(event) => setOffer({ ...offer, description: event.target.value })}
                        />
                    </label>
                    <div className="admin-combo-multiple-images">
                        <span>Offer images</span>
                        <input
                            id="combo-offer-multiple-images"
                            type="file"
                            accept="image/*"
                            multiple
                            onChange={handleImageSelection}
                        />
                        <label htmlFor="combo-offer-multiple-images" className="admin-combo-upload-button">
                            + Add multiple images
                        </label>
                        {selectedImages.length > 0 && (
                            <small>{selectedImages.length} image{selectedImages.length === 1 ? '' : 's'} selected</small>
                        )}
                    </div>
                    <label>
                        Status
                        <select
                            value={offer.status}
                            onChange={(event) => setOffer({ ...offer, status: event.target.value })}
                        >
                            <option value="draft">Draft</option>
                            <option value="active">Active</option>
                            <option value="sold">Sold</option>
                            <option value="archived">Archived</option>
                        </select>
                    </label>
                </div>
                {editingId && existingImages.length > 0 && (
                    <div style={{ marginTop: '16px' }}>
                        <p className="admin-selected-files" style={{ marginBottom: '8px' }}>
                            Current offer photos ({existingImages.length})
                        </p>
                        <div className="admin-image-preview-grid">
                            {existingImages.map((image, index) => (
                                <div className="admin-image-preview" key={image.id}>
                                    <img src={image.image} alt={`Combo offer image ${index + 1}`} />
                                    <span>{image.is_primary ? 'Primary image' : `Image ${index + 1}`}</span>
                                    <div className="admin-image-preview-actions">
                                        {!image.is_primary && (
                                            <button
                                                type="button"
                                                className="admin-image-set-primary-button"
                                                onClick={() => handleSetPrimaryExistingImage(image.id)}
                                                title="Set as primary photo"
                                            >
                                                Set primary
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            className="admin-image-remove-button"
                                            onClick={() => handleRemoveExistingImage(image.id)}
                                            aria-label={`Delete image ${index + 1}`}
                                            title="Delete photo"
                                        >
                                            ×
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {selectedImages.length > 0 && (
                    <div style={{ marginTop: '16px' }}>
                        <p className="admin-selected-files" style={{ marginBottom: '8px' }}>
                            New photos ready to upload ({selectedImages.length})
                        </p>
                        <div className="admin-image-preview-grid">
                            {selectedImages.map((image, index) => (
                                <div className="admin-image-preview" key={`${image.file.name}-${index}`}>
                                    <img src={image.previewUrl} alt={`Selected combo offer image ${index + 1}`} />
                                    <span>New image {index + 1}</span>
                                    <div className="admin-image-preview-actions">
                                        <button
                                            type="button"
                                            className="admin-image-edit-button"
                                            onClick={() => setEditingImageIndex(index)}
                                        >
                                            Edit photo
                                        </button>
                                        <button
                                            type="button"
                                            className="admin-image-remove-button"
                                            onClick={() => handleRemoveSelectedImage(index)}
                                            aria-label={`Remove image ${index + 1}`}
                                            title="Remove photo"
                                        >
                                            ×
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
                <div className="admin-form-actions">
                    <button className="admin-primary-button" disabled={isSaving}>
                        {isSaving ? 'Saving…' : editingId ? 'Save changes' : 'Add offer'}
                    </button>
                    {editingId && (
                        <button className="admin-secondary-button" type="button" onClick={resetForm}>
                            Cancel edit
                        </button>
                    )}
                </div>
            </form>

            <div className="admin-table-card">
                <table>
                    <thead>
                        <tr><th>Offer</th><th>Price</th><th>Status</th><th>Actions</th></tr>
                    </thead>
                    <tbody>
                        {offers.map((item) => (
                            <tr key={item.id}>
                                <td>
                                    <strong>{item.title}</strong>
                                    <small>{item.description}</small>
                                </td>
                                <td>
                                    ₹{Number(item.offer_price).toLocaleString('en-IN')}
                                    <small><s>₹{Number(item.original_price).toLocaleString('en-IN')}</s></small>
                                </td>
                                <td><select value={item.status} aria-label={`Status for ${item.title}`} onChange={(event) => handleStatusChange(item, event.target.value)}><option value="draft">Draft</option><option value="active">Active</option><option value="sold">Sold</option><option value="archived">Archived</option></select></td>
                                <td className="admin-product-actions">
                                    <button
                                        type="button"
                                        className="admin-edit-button"
                                        onClick={() => handleEdit(item)}
                                    >
                                        Edit
                                    </button>
                                    <button
                                        type="button"
                                        className="admin-delete-button"
                                        onClick={() => handleDelete(item)}
                                    >
                                        Remove
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {isLoading && <p className="admin-empty">Loading combo offers…</p>}
                {!isLoading && !offers.length && !errorMessage && (
                    <p className="admin-empty">No combo offers yet.</p>
                )}
            </div>
            {!isLoading && !errorMessage && pagination.count > 0 && (
                <Pagination
                    page={page}
                    pageSize={pageSize}
                    count={pagination.count}
                    onPageChange={(nextPage) => { setIsLoading(true); setPage(nextPage); }}
                    onPageSizeChange={(size) => { setIsLoading(true); setPageSize(size); setPage(1); }}
                />
            )}
            {editingImageIndex !== null && selectedImages[editingImageIndex] && (
                <ProductImageEditor
                    file={selectedImages[editingImageIndex].file}
                    previewUrl={selectedImages[editingImageIndex].previewUrl}
                    onSave={(editedFile) => {
                        handleSaveEditedImage(editingImageIndex, editedFile);
                    }}
                    onCancel={() => setEditingImageIndex(null)}
                    initialPreset="landscape"
                    title="Edit combo offer photo"
                    subtitle="Crop and resize the photo before uploading."
                />
            )}
        </div>
    );
}

export default AdminComboOffers;
