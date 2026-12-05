import { useCallback, useEffect, useState } from 'react';
import api from '../../services/api';
import Pagination from '../../components/Pagination';
import { useNotifications } from '../../context/NotificationContext';

const emptyCategory = {
    name: '',
    description: '',
    is_active: true,
    specifications: []
};

function asList(responseData) {
    return Array.isArray(responseData) ? responseData : responseData?.results || [];
}

function getErrorMessage(error, fallbackMessage) {
    const data = error.response?.data;
    return data?.message || (data && typeof data === 'object' ? Object.values(data).flat().join(' ') : fallbackMessage) || fallbackMessage;
}

function AdminCategories() {
    const { confirm } = useNotifications();
    const [categories, setCategories] = useState([]);
    const [category, setCategory] = useState(emptyCategory);
    const [editingCategoryId, setEditingCategoryId] = useState(null);
    const [errorMessage, setErrorMessage] = useState('');
    const [notice, setNotice] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(12);
    const [pagination, setPagination] = useState({ count: 0 });

    const fetchCategories = useCallback(async (pageNumber = page) => {
        const response = await api.get('categories/', {
            params: { admin_view: 'true', page: pageNumber, page_size: pageSize }
        });
        return response.data;
    }, [page, pageSize]);

    const loadCategories = useCallback(async (pageNumber = page) => {
        const data = await fetchCategories(pageNumber);
        const list = asList(data);
        setCategories(list);
        setPagination({ count: data?.count ?? list.length });
    }, [fetchCategories, page]);

    async function handleStatusChange(selectedCategory, status) {
        try {
            const is_active = status === 'active';
            await api.patch(`categories/${selectedCategory.id}/`, { is_active });
            setCategories((currentCategories) => currentCategories.map((item) => (
                item.id === selectedCategory.id ? { ...item, is_active } : item
            )));
            setErrorMessage('');
            setNotice('Category status updated.');
        } catch (requestError) {
            setErrorMessage(getErrorMessage(requestError, 'We couldn’t update this category.'));
        }
    }

    useEffect(() => {
        let isCurrentRequest = true;

        fetchCategories()
            .then((data) => {
                if (isCurrentRequest) {
                    const list = asList(data);
                    setCategories(list);
                    setPagination({ count: data?.count ?? list.length });
                }
            })
            .catch(() => {
                if (isCurrentRequest) setErrorMessage('We couldn’t load categories.');
            })
            .finally(() => {
                if (isCurrentRequest) setIsLoading(false);
            });

        return () => {
            isCurrentRequest = false;
        };
    }, [fetchCategories]);

    function showNotice(message) {
        setNotice(message);
        setErrorMessage('');
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setErrorMessage('');

        if (!category.name?.trim()) {
            setErrorMessage('Please enter a category name.');
            return;
        }
        if (category.name.trim().length > 100) {
            setErrorMessage('Category name cannot exceed 100 characters.');
            return;
        }

        const specificationNames = category.specifications.map((specification) => (
            specification.name.trim().toLowerCase()
        ));
        if (category.specifications.some((specification) => !specification.name.trim())) {
            setErrorMessage('Enter a name for each specification.');
            return;
        }
        if (new Set(specificationNames).size !== specificationNames.length) {
            setErrorMessage('Specification names must be unique within a category.');
            return;
        }
        if (category.specifications.some((specification) => (
            specification.field_type === 'dropdown' &&
            !specification.options.some((option) => option.trim())
        ))) {
            setErrorMessage('Add at least one option to each dropdown specification.');
            return;
        }

        setIsSaving(true);

        try {
            const payload = {
                ...category,
                name: category.name.trim(),
                description: category.description?.trim() || '',
                specifications: category.specifications.map((specification, index) => ({
                    ...(specification.id ? { id: specification.id } : {}),
                    name: specification.name.trim(),
                    field_type: specification.field_type,
                    is_required: specification.is_required,
                    options: specification.field_type === 'dropdown'
                        ? specification.options.map((option) => option.trim()).filter(Boolean)
                        : [],
                    display_order: index
                }))
            };

            if (editingCategoryId) {
                await api.patch(`categories/${editingCategoryId}/`, payload);
            } else {
                await api.post('categories/', payload);
            }

            await loadCategories();
            setCategory(emptyCategory);
            setEditingCategoryId(null);
            showNotice(editingCategoryId ? 'Category updated.' : 'Category added.');
        } catch (requestError) {
            setErrorMessage(getErrorMessage(requestError, 'We couldn’t save this category.'));
        } finally {
            setIsSaving(false);
        }
    }

    function handleEdit(selectedCategory) {
        setCategory({
            name: selectedCategory.name,
            description: selectedCategory.description || '',
            is_active: selectedCategory.is_active,
            specifications: (selectedCategory.specifications || [])
                .filter((specification) => specification.is_active)
                .map((specification) => ({
                    ...specification,
                    options: specification.options || []
                }))
        });
        setEditingCategoryId(selectedCategory.id);
    }

    function updateSpecification(index, field, value) {
        setCategory((current) => ({
            ...current,
            specifications: current.specifications.map((specification, itemIndex) => (
                itemIndex === index
                    ? { ...specification, [field]: value }
                    : specification
            ))
        }));
    }

    function moveSpecification(index, direction) {
        setCategory((current) => {
            const nextSpecifications = [...current.specifications];
            const destination = index + direction;
            if (destination < 0 || destination >= nextSpecifications.length) {
                return current;
            }
            [nextSpecifications[index], nextSpecifications[destination]] = [
                nextSpecifications[destination],
                nextSpecifications[index]
            ];
            return { ...current, specifications: nextSpecifications };
        });
    }

    function resetForm() {
        setCategory(emptyCategory);
        setEditingCategoryId(null);
    }

    async function handleDelete(categoryId) {
        const shouldDelete = await confirm({
            title: 'Delete category?',
            message: 'Move its products to another category before deleting it.',
            confirmLabel: 'Delete category',
            danger: true
        });
        if (!shouldDelete) return;

        try {
            await api.delete(`categories/${categoryId}/`);
            const nextPage = categories.length === 1 && page > 1 ? page - 1 : page;
            if (nextPage !== page) {
                setIsLoading(true);
                setPage(nextPage);
            }
            await loadCategories(nextPage);
            showNotice('Category deleted.');
        } catch (requestError) {
            setErrorMessage(getErrorMessage(requestError, 'We couldn’t delete this category. Move its products to another category first.'));
        }
    }

    return (
        <div className="admin-page">
            <div className="admin-page-heading"><div><h2>Categories</h2><p>Group products into easy-to-browse categories.</p></div></div>
            {notice && <p className="admin-notice" role="status">{notice}</p>}
            {errorMessage && <p className="admin-error" role="alert">{errorMessage}</p>}

            <form className="admin-card admin-category-form" onSubmit={handleSubmit}>
                <h2>{editingCategoryId ? 'Edit category' : 'Add category'}</h2>
                <div className="admin-form-grid">
                    <label>Category name<input required value={category.name} onChange={(event) => setCategory({ ...category, name: event.target.value })} /></label>
                    <label className="admin-form-full">Description <span>Optional</span><textarea rows="3" value={category.description} onChange={(event) => setCategory({ ...category, description: event.target.value })} /></label>
                </div>
                <section className="admin-specification-builder" aria-labelledby="category-specifications-heading">
                    <div className="admin-specification-builder-heading">
                        <div>
                            <h3 id="category-specifications-heading">Category Specifications</h3>
                            <p>Removed specifications are retired; existing product values are kept.</p>
                        </div>
                        <button
                            type="button"
                            className="admin-secondary-button"
                            onClick={() => setCategory((current) => ({
                                ...current,
                                specifications: [
                                    ...current.specifications,
                                    {
                                        name: '',
                                        field_type: 'text',
                                        is_required: false,
                                        options: []
                                    }
                                ]
                            }))}
                        >
                            Add specification
                        </button>
                    </div>
                    {category.specifications.length > 0 ? (
                        <div className="admin-specification-list">
                            {category.specifications.map((specification, index) => (
                                <div className="admin-specification-row" key={specification.id || `new-${index}`}>
                                    <label>
                                        Specification name
                                        <input
                                            required
                                            value={specification.name}
                                            onChange={(event) => updateSpecification(index, 'name', event.target.value)}
                                        />
                                    </label>
                                    <label>
                                        Field type
                                        <select
                                            value={specification.field_type}
                                            onChange={(event) => updateSpecification(index, 'field_type', event.target.value)}
                                        >
                                            <option value="text">Text</option>
                                            <option value="number">Number</option>
                                            <option value="dropdown">Dropdown</option>
                                        </select>
                                    </label>
                                    <label className="admin-checkbox-label">
                                        <input
                                            type="checkbox"
                                            checked={specification.is_required}
                                            onChange={(event) => updateSpecification(index, 'is_required', event.target.checked)}
                                        />
                                        Required
                                    </label>
                                    {specification.field_type === 'dropdown' && (
                                        <label className="admin-form-full">
                                            Dropdown options <span>One option per line</span>
                                            <textarea
                                                rows="3"
                                                value={specification.options.join('\n')}
                                                onChange={(event) => updateSpecification(
                                                    index,
                                                    'options',
                                                    event.target.value.split('\n')
                                                )}
                                            />
                                        </label>
                                    )}
                                    <div className="admin-specification-actions">
                                        <button type="button" onClick={() => moveSpecification(index, -1)} disabled={index === 0} aria-label={`Move ${specification.name || 'specification'} up`}>Move up</button>
                                        <button type="button" onClick={() => moveSpecification(index, 1)} disabled={index === category.specifications.length - 1} aria-label={`Move ${specification.name || 'specification'} down`}>Move down</button>
                                        <button
                                            type="button"
                                            className="admin-delete-button"
                                            onClick={() => setCategory((current) => ({
                                                ...current,
                                                specifications: current.specifications.filter((_, itemIndex) => itemIndex !== index)
                                            }))}
                                        >
                                            Remove
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="admin-empty">No specifications configured for this category.</p>
                    )}
                </section>
                <div className="admin-form-actions"><button className="admin-primary-button" disabled={isSaving}>{isSaving ? 'Saving…' : editingCategoryId ? 'Update category' : 'Add category'}</button>
                    {editingCategoryId && <button className="admin-cancel-link" type="button" onClick={resetForm}>Cancel</button>}</div>
            </form>

            <div className="admin-table-card admin-category-table">
                <table><thead><tr><th>Category</th><th>Description</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>{categories.map((item) => <tr key={item.id}><td><strong>{item.name}</strong></td><td>{item.description || '—'}</td><td><select value={item.is_active ? 'active' : 'inactive'} aria-label={`Status for ${item.name}`} onChange={(event) => handleStatusChange(item, event.target.value)}><option value="active">Active</option><option value="inactive">Inactive</option></select></td>
                    <td className="admin-table-actions"><button type="button" onClick={() => handleEdit(item)}>Edit</button><button type="button" className="admin-delete-button" onClick={() => handleDelete(item.id)}>Delete</button></td></tr>)}</tbody>
                </table>
                {!isLoading && !categories.length && <p className="admin-empty">No categories yet.</p>}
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
        </div>
    );
}

export default AdminCategories;
