import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../../services/api';
import ProductImageEditor from '../../components/admin/ProductImageEditor';
import { useNotifications } from '../../context/NotificationContext';
import '../../layouts/Admin.css';

const initialProduct = {
    category: '',
    name: '',
    brand: '',
    model: '',
    description: '',
    price: '',
    shipment_charge: '0',
    condition: 'excellent',
    warranty: '',
    status: 'draft',
    specifications: {}
};

function AddProduct() {
    const navigate = useNavigate();
    const { productId } = useParams();
    const { notify, confirm } = useNotifications();
    const isEditMode = Boolean(productId);
    const [product, setProduct] = useState(initialProduct);
    const [categories, setCategories] = useState([]);
    const [specificationValuesByCategory, setSpecificationValuesByCategory] = useState({});
    const [existingImages, setExistingImages] = useState([]);
    const [selectedImages, setSelectedImages] = useState([]);
    const [editingImageIndex, setEditingImageIndex] = useState(null);
    const [selectedVideo, setSelectedVideo] = useState(null);
    const [videoPreviewUrl, setVideoPreviewUrl] = useState('');
    const [existingVideoUrl, setExistingVideoUrl] = useState('');
    const [isDeletingVideo, setIsDeletingVideo] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const imagePreviewUrls = useRef(new Set());

    function getSaveErrorMessage(requestError, productWasSaved) {
        const data = requestError.response?.data;
        const fallback = productWasSaved
            ? 'The product was saved, but its images could not be uploaded.'
            : 'We couldn’t save this product.';

        if (data?.message || data?.detail || data?.error) {
            return data.message || data.detail || data.error;
        }

        if (data && typeof data === 'object') {
            const messages = Object.values(data).flat().filter(Boolean);
            if (messages.length) return messages.join(' ');
        }

        if (!requestError.response) {
            return 'We couldn’t reach the server. Check that the backend is running, then try again.';
        }

        return fallback;
    }

    useEffect(() => () => {
        imagePreviewUrls.current.forEach((previewUrl) => URL.revokeObjectURL(previewUrl));
        imagePreviewUrls.current.clear();
        if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    }, []);

    useEffect(() => {
        async function loadProductForm() {
            try {
                const categoryResponse = await api.get('categories/', {
                    params: { admin_view: 'true', page_size: 100 }
                });
                setCategories(Array.isArray(categoryResponse.data) ? categoryResponse.data : categoryResponse.data.results || []);

                if (isEditMode) {
                    const productResponse = await api.get(`products/${productId}/`, {
                        params: { admin_view: 'true' }
                    });
                    const existingProduct = productResponse.data;
                    const categoryId = existingProduct.category?.id
                        ? String(existingProduct.category.id)
                        : (existingProduct.category ? String(existingProduct.category) : '');
                    const categoryValues = {};
                    (existingProduct.specification_history || []).forEach((historyItem) => {
                        if (historyItem.category_id) {
                            categoryValues[String(historyItem.category_id)] = historyItem.specifications || {};
                        }
                    });
                    categoryValues[categoryId] = existingProduct.specifications || {};
                    setSpecificationValuesByCategory(categoryValues);
                    setProduct({
                        category: categoryId,
                        name: existingProduct.name,
                        brand: existingProduct.brand,
                        model: existingProduct.model,
                        description: existingProduct.description,
                        price: existingProduct.price,
                        shipment_charge: existingProduct.shipment_charge !== undefined && existingProduct.shipment_charge !== null ? String(existingProduct.shipment_charge) : '0',
                        condition: existingProduct.condition,
                        warranty: existingProduct.warranty || '',
                        status: existingProduct.status,
                        specifications: existingProduct.specifications || {}
                    });
                    if (Array.isArray(existingProduct.images)) {
                        setExistingImages(existingProduct.images);
                    }
                    if (existingProduct.video) {
                        setExistingVideoUrl(existingProduct.video);
                    }
                }
            } catch {
                setErrorMessage(isEditMode ? 'We couldn’t load this product.' : 'We couldn’t load product categories.');
            } finally {
                setIsLoading(false);
            }
        }
        loadProductForm();
    }, [isEditMode, productId]);

    function updateProduct(fieldName, value) {
        setProduct({ ...product, [fieldName]: value });
    }

    function updateSpecification(specKey, value) {
        const specifications = {
            ...product.specifications,
            [specKey]: value
        };
        setProduct({ ...product, specifications });
        setSpecificationValuesByCategory((current) => ({
            ...current,
            [product.category]: specifications
        }));
    }

    function buildSpecificationsPayload() {
        const specificationKeys = selectedSpecifications.length
            ? selectedSpecifications.map((specification) => specification.slug)
            : Object.keys(product.specifications || {});
        const filledSpecifications = Object.fromEntries(
            specificationKeys
                .filter((key) => key in (product.specifications || {}))
                .map((key) => [key, product.specifications[key]])
                .map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value])
                .filter(([, value]) => value)
        );
        return Object.keys(filledSpecifications).length ? filledSpecifications : null;
    }

    const selectedCategory = categories.find(
        (category) => String(category.id) === String(product.category)
    );
    const selectedSpecifications = (selectedCategory?.specifications || [])
        .filter((specification) => specification.is_active)
        .sort((first, second) => first.display_order - second.display_order);
    const displayedSpecifications = selectedSpecifications.length
        ? selectedSpecifications
        : Object.keys(product.specifications || {}).map((slug) => {
            const retiredSpecification = (selectedCategory?.specifications || [])
                .find((specification) => specification.slug === slug);
            return (retiredSpecification || selectedCategory?.specifications?.length)
                ? {
                    ...retiredSpecification,
                    slug,
                    name: retiredSpecification?.name || slug.replace(/_/g, ' '),
                    field_type: retiredSpecification?.field_type || 'text',
                    is_required: false,
                    options: retiredSpecification?.options || [],
                    is_retired: true
                }
                : {
                    slug,
                    name: slug.replace(/_/g, ' '),
                    field_type: 'text',
                    is_required: false,
                    options: []
                };
        });

    function handleCategoryChange(categoryId) {
        setProduct({
            ...product,
            category: categoryId,
            specifications: specificationValuesByCategory[categoryId] || {}
        });
    }

    function handleImageSelection(event) {
        const selectedFiles = Array.from(event.target.files || []);
        const imageFiles = selectedFiles.filter((file) => file.type.startsWith('image/'));
        const newImages = imageFiles.map((file) => {
            const previewUrl = URL.createObjectURL(file);
            imagePreviewUrls.current.add(previewUrl);
            return { file, previewUrl };
        });
        setSelectedImages((currentImages) => [...currentImages, ...newImages]);
        event.target.value = '';
    }

    function handleRemoveImage(imageIndex) {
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

    async function handleSetPrimaryImage(imageId) {
        try {
            await api.patch(`products/${productId}/images/${imageId}/`, { is_primary: true });
            setExistingImages((current) =>
                current.map((img) => ({
                    ...img,
                    is_primary: img.id === imageId
                }))
            );
            notify('Primary photo updated.');
        } catch {
            notify('Could not update primary photo.', 'error');
        }
    }

    async function handleRemoveExistingImage(imageId) {
        const shouldDelete = await confirm({
            title: 'Delete photo?',
            message: 'Are you sure you want to delete this photo from the product?',
            confirmLabel: 'Delete photo',
            danger: true
        });

        if (!shouldDelete) return;

        try {
            await api.delete(`products/${productId}/images/${imageId}/`);
            setExistingImages((current) => {
                const updated = current.filter((img) => img.id !== imageId);
                const wasPrimary = current.find((img) => img.id === imageId)?.is_primary;
                if (wasPrimary && updated.length > 0 && !updated.some((img) => img.is_primary)) {
                    updated[0] = { ...updated[0], is_primary: true };
                }
                return updated;
            });
            notify('Photo deleted.');
        } catch {
            notify('Could not delete the image. Please try again.', 'error');
        }
    }

    function handleVideoSelection(event) {
        const file = event.target.files?.[0];
        if (!file || !file.type.startsWith('video/')) return;
        if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
        setSelectedVideo(file);
        setVideoPreviewUrl(URL.createObjectURL(file));
        event.target.value = '';
    }

    async function handleRemoveVideo() {
        if (selectedVideo) {
            if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
            setSelectedVideo(null);
            setVideoPreviewUrl('');
            notify('Video removed.');
            return;
        }

        if (existingVideoUrl && isEditMode) {
            const shouldRemove = await confirm({
                title: 'Remove video?',
                message: 'Are you sure you want to remove the video from this product?',
                confirmLabel: 'Remove video',
                danger: true
            });

            if (!shouldRemove) return;

            try {
                setIsDeletingVideo(true);
                await api.delete(`products/${productId}/delete-video/`);
                setExistingVideoUrl('');
                notify('Video removed successfully.');
            } catch {
                notify('Could not remove the video. Please try again.', 'error');
            } finally {
                setIsDeletingVideo(false);
            }
        }
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setErrorMessage('');

        if (!product.category) {
            setErrorMessage('Please select a category.');
            return;
        }
        if (!product.name?.trim()) {
            setErrorMessage('Please enter a product name.');
            return;
        }
        if (product.name.trim().length > 200) {
            setErrorMessage('Product name cannot exceed 200 characters.');
            return;
        }
        if (!product.brand?.trim()) {
            setErrorMessage('Please enter a brand.');
            return;
        }
        if (!product.model?.trim()) {
            setErrorMessage('Please enter a model.');
            return;
        }
        if (!product.description?.trim()) {
            setErrorMessage('Please enter a product description.');
            return;
        }
        if (!product.price || Number(product.price) <= 0) {
            setErrorMessage('Please enter a valid price greater than 0.');
            return;
        }
        if (product.shipment_charge !== '' && product.shipment_charge !== undefined && Number(product.shipment_charge) < 0) {
            setErrorMessage('Shipment charge cannot be negative.');
            return;
        }

        setIsSaving(true);

        let productWasSaved = false;
        try {
            const productData = {
                ...product,
                name: product.name.trim(),
                brand: product.brand.trim(),
                model: product.model.trim(),
                description: product.description.trim(),
                warranty: product.warranty?.trim() || '',
                category: Number(product.category),
                price: Number(product.price),
                shipment_charge: Math.max(0, Number(product.shipment_charge || 0)),
                specifications: buildSpecificationsPayload()
            };
            const productResponse = isEditMode
                ? await api.patch(`products/${productId}/`, productData, { params: { admin_view: 'true' } })
                : await api.post('products/', productData);
            productWasSaved = true;
            const savedProductId = productResponse.data.id;

            if (selectedImages.length) {
                const imageFormData = new FormData();
                selectedImages.forEach((image) => imageFormData.append('images', image.file));
                await api.post(`products/${savedProductId}/upload-images/`, imageFormData);
            }

            if (selectedVideo) {
                const videoFormData = new FormData();
                videoFormData.append('video', selectedVideo);
                await api.post(`products/${savedProductId}/upload-video/`, videoFormData);
            } else if (!existingVideoUrl && isEditMode) {
                // Video was removed — delete it from the server
                try {
                    await api.delete(`products/${savedProductId}/delete-video/`);
                } catch {
                    // Ignore 404 (no video to delete)
                }
            }

            navigate('/admin/inventory', { state: { notice: isEditMode ? 'Product updated.' : 'Product added.' } });
        } catch (requestError) {
            setErrorMessage(getSaveErrorMessage(requestError, productWasSaved));
        } finally {
            setIsSaving(false);
        }
    }

    return (
        <div className="admin-page">
            <div className="admin-page-heading">
                <div><h2>{isEditMode ? 'Edit product' : 'Add product'}</h2><p>{isEditMode ? 'Update the listing or add more photos.' : 'Add a product to your storefront.'}</p></div>
                <Link className="admin-secondary-button" to="/admin/inventory">Back to products</Link>
            </div>

            {errorMessage && <p className="admin-error" role="alert">{errorMessage}</p>}

            <form className="admin-product-form" onSubmit={handleSubmit}>
                <section className="admin-card">
                    <h2>Product details</h2>
                    <div className="admin-form-grid">
                        <label>Product name<input required value={product.name} onChange={(event) => updateProduct('name', event.target.value)} /></label>
                        <label>Category<select required value={product.category} onChange={(event) => handleCategoryChange(event.target.value)} disabled={isLoading}><option value="">Select a category</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
                        <label>Brand<input required value={product.brand} onChange={(event) => updateProduct('brand', event.target.value)} /></label>
                        <label>Model<input required value={product.model} onChange={(event) => updateProduct('model', event.target.value)} /></label>
                        <label>Price (₹)<input required min="0" step="0.01" type="number" value={product.price} onChange={(event) => updateProduct('price', event.target.value)} /></label>
                        <label>Shipment charge (₹) <span>(Optional, 0 for free)</span><input min="0" step="0.01" type="number" value={product.shipment_charge} placeholder="0.00" onChange={(event) => updateProduct('shipment_charge', event.target.value)} /></label>
                        <label>Condition<select value={product.condition} onChange={(event) => updateProduct('condition', event.target.value)}><option value="like_new">Like new</option><option value="excellent">Excellent</option><option value="good">Good</option><option value="fair">Fair</option></select></label>
                        <label>Listing status<select value={product.status} onChange={(event) => updateProduct('status', event.target.value)}><option value="draft">Draft</option><option value="active">Active</option><option value="sold">Sold</option><option value="archived">Archived</option></select></label>
                        <label>Warranty <span>Optional</span><input value={product.warranty} placeholder="For example: 6 months" onChange={(event) => updateProduct('warranty', event.target.value)} /></label>
                        <label className="admin-form-full">Description<textarea required rows="5" placeholder="Describe its condition, what’s included, and any known issues." value={product.description} onChange={(event) => updateProduct('description', event.target.value)} /></label>
                    </div>
                </section>

                <section className="admin-card">
                    <h2>Dynamic specifications</h2>
                    {!product.category && <p className="admin-helper-text">Select a category to see its specifications.</p>}
                    {product.category && !displayedSpecifications.length && (
                        <p className="admin-helper-text">No specifications are configured for this category.</p>
                    )}
                    {displayedSpecifications.length > 0 && (
                        <div className="admin-form-grid">
                            {displayedSpecifications.map((specification) => (
                                <label key={specification.slug}>
                                    {specification.name}
                                    <span>{specification.is_retired
                                        ? 'Retired; saved value preserved'
                                        : specification.is_required ? 'Required' : 'Optional'}</span>
                                    {specification.field_type === 'dropdown' ? (
                                        <select
                                            required={specification.is_required}
                                            disabled={specification.is_retired}
                                            value={product.specifications[specification.slug] || ''}
                                            onChange={(event) => updateSpecification(specification.slug, event.target.value)}
                                        >
                                            <option value="">Select an option</option>
                                            {(specification.options || []).map((option) => (
                                                <option key={option} value={option}>{option}</option>
                                            ))}
                                        </select>
                                    ) : (
                                        <input
                                            type={specification.field_type === 'number' ? 'number' : 'text'}
                                            step={specification.field_type === 'number' ? 'any' : undefined}
                                            required={specification.is_required}
                                            disabled={specification.is_retired}
                                            value={product.specifications[specification.slug] || ''}
                                            onChange={(event) => updateSpecification(specification.slug, event.target.value)}
                                        />
                                    )}
                                </label>
                            ))}
                        </div>
                    )}
                </section>

                <section className="admin-card">
                    <h2>Product images</h2>
                    <p className="admin-helper-text">Add product photos, then crop, rotate, and resize each one before uploading. The first photo will be the main image.</p>
                    <label className="admin-file-input">Add images<input type="file" accept="image/*" multiple onChange={handleImageSelection} /></label>

                    {/* Existing product images on server */}
                    {existingImages.length > 0 && (
                        <div style={{ marginTop: '16px' }}>
                            <p className="admin-selected-files" style={{ marginBottom: '8px' }}>
                                Current product photos ({existingImages.length})
                            </p>
                            <div className="admin-image-preview-grid">
                                {existingImages.map((img, index) => (
                                    <div className="admin-image-preview" key={img.id || index}>
                                        <img
                                            src={img.image}
                                            alt={`Product image ${index + 1}`}
                                        />
                                        <span>{img.is_primary ? 'Primary image' : `Image ${index + 1}`}</span>
                                        <div className="admin-image-preview-actions">
                                            {!img.is_primary && (
                                                <button
                                                    type="button"
                                                    className="admin-image-set-primary-button"
                                                    onClick={() => handleSetPrimaryImage(img.id)}
                                                    title="Set as primary photo"
                                                >
                                                    Set primary
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                className="admin-image-remove-button"
                                                onClick={() => handleRemoveExistingImage(img.id)}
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

                    {/* Newly selected images to upload */}
                    {selectedImages.length > 0 && (
                        <div style={{ marginTop: '16px' }}>
                            <p className="admin-selected-files" style={{ marginBottom: '8px' }}>
                                New photos ready to upload ({selectedImages.length})
                            </p>
                            <div className="admin-image-preview-grid">
                                {selectedImages.map((image, index) => (
                                    <div className="admin-image-preview" key={`${image.file.name}-${index}`}>
                                        <img
                                            src={image.previewUrl}
                                            alt={`Selected product image ${index + 1}`}
                                        />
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
                                                onClick={() => handleRemoveImage(index)}
                                                aria-label={`Remove image ${index + 1}`}
                                            >
                                                ×
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </section>

                <section className="admin-card">
                    <h2>Product video</h2>
                    <p className="admin-helper-text">Add an optional product demo or showcase video (MP4, WebM, MOV, MKV — max 50 MB).</p>

                    {!videoPreviewUrl && !existingVideoUrl && (
                        <label className="admin-file-input">Add video<input type="file" accept="video/mp4,video/webm,video/quicktime,video/x-matroska" onChange={handleVideoSelection} /></label>
                    )}

                    {(videoPreviewUrl || existingVideoUrl) && (
                        <div style={{ marginTop: '14px' }}>
                            <p className="admin-selected-files" style={{ marginBottom: '8px' }}>
                                {selectedVideo ? 'New video ready to upload' : 'Current product video'}
                            </p>
                            <div className="admin-video-preview">
                                <video
                                    key={videoPreviewUrl || existingVideoUrl}
                                    controls
                                    preload="metadata"
                                    src={videoPreviewUrl || existingVideoUrl}
                                >
                                    Your browser does not support the video tag.
                                </video>
                                <div className="admin-video-preview-actions">
                                    <label className="admin-file-input">
                                        {selectedVideo ? 'Change video' : 'Replace video'}
                                        <input type="file" accept="video/mp4,video/webm,video/quicktime,video/x-matroska" onChange={handleVideoSelection} />
                                    </label>
                                    <button
                                        type="button"
                                        className="admin-image-remove-button"
                                        onClick={handleRemoveVideo}
                                        disabled={isDeletingVideo}
                                        aria-label="Remove video"
                                    >
                                        {isDeletingVideo ? 'Removing…' : 'Remove video'}
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </section>

                <div className="admin-form-actions"><button className="admin-primary-button" disabled={isSaving || isLoading}>{isSaving ? (isEditMode ? 'Saving changes…' : 'Adding product…') : (isEditMode ? 'Save changes' : 'Add product')}</button><Link className="admin-cancel-link" to="/admin/inventory">Cancel</Link></div>
            </form>

            {editingImageIndex !== null && selectedImages[editingImageIndex] && (
                <ProductImageEditor
                    file={selectedImages[editingImageIndex].file}
                    previewUrl={selectedImages[editingImageIndex].previewUrl}
                    onSave={(editedFile) => handleSaveEditedImage(editingImageIndex, editedFile)}
                    onCancel={() => setEditingImageIndex(null)}
                />
            )}
        </div>
    );
}

export default AddProduct;
