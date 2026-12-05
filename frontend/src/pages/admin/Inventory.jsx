import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import api from '../../services/api';
import Pagination from '../../components/Pagination';
import { useNotifications } from '../../context/NotificationContext';
import { useDebounce } from '../../hooks/useDebounce';
import { downloadCsv, fetchAllPages } from '../../utils/csvExport';

function asList(responseData) {
    return Array.isArray(responseData) ? responseData : responseData?.results || [];
}

function AdminInventory() {
    const location = useLocation();
    const { confirm } = useNotifications();
    const [products, setProducts] = useState([]);
    const [categories, setCategories] = useState([]);
    const [selectedCategory, setSelectedCategory] = useState('');
    const [selectedStatus, setSelectedStatus] = useState('');
    const [selectedCondition, setSelectedCondition] = useState('');
    const [searchTerm, setSearchTerm] = useState('');
    const [errorMessage, setErrorMessage] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [isExporting, setIsExporting] = useState(false);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(12);
    const [pagination, setPagination] = useState({ count: 0 });

    const debouncedSearch = useDebounce(searchTerm, 400);

    const fetchProducts = useCallback(async (pageNumber = page) => {
        const response = await api.get('products/', {
            params: {
                admin_view: 'true',
                page: pageNumber,
                page_size: pageSize,
                search: debouncedSearch.trim(),
                category: selectedCategory,
                status: selectedStatus,
                condition: selectedCondition
            }
        });
        return response.data;
    }, [page, pageSize, debouncedSearch, selectedCategory, selectedStatus, selectedCondition]);

    useEffect(() => {
        let isCurrentRequest = true;

        fetchProducts()
            .then((data) => {
                if (isCurrentRequest) {
                    setProducts(asList(data));
                    setPagination({ count: data?.count ?? asList(data).length });
                    setErrorMessage('');
                }
            })
            .catch(() => {
                if (isCurrentRequest) {
                    setErrorMessage('We couldn’t load products.');
                }
            })
            .finally(() => {
                if (isCurrentRequest) setIsLoading(false);
            });

        return () => {
            isCurrentRequest = false;
        };
    }, [fetchProducts]);

    useEffect(() => {
        api.get('categories/', { params: { admin_view: 'true', page_size: 100 } })
            .then((response) => setCategories(asList(response.data)))
            .catch(() => setCategories([]));
    }, []);

    async function handleStatusChange(product, status) {
        try {
            await api.patch(`products/${product.id}/`, { status }, {
                params: { admin_view: 'true' }
            });
            setErrorMessage('');
            const data = await fetchProducts();
            setProducts(asList(data));
            setPagination({ count: data?.count ?? asList(data).length });
        } catch {
            setErrorMessage('We couldn’t update this product. Check that you have admin access.');
        }
    }

    async function handleDeleteProduct(product) {
        const shouldDelete = await confirm({
            title: 'Remove product?',
            message: `Remove "${product.name}"? This can’t be undone.`,
            confirmLabel: 'Remove product',
            danger: true
        });

        if (!shouldDelete) return;

        try {
            await api.delete(`products/${product.id}/`, {
                params: { admin_view: 'true' }
            });
            const remainingProducts = products.filter((item) => item.id !== product.id);
            setProducts(remainingProducts);
            setPagination((current) => ({ ...current, count: Math.max(0, current.count - 1) }));
            if (!remainingProducts.length && page > 1) {
                setIsLoading(true);
                setPage(page - 1);
            }
            setErrorMessage('');
        } catch {
            setErrorMessage('We couldn’t remove this product. Please try again.');
        }
    }

    function clearFilters() {
        setIsLoading(true);
        setSelectedCategory('');
        setSelectedStatus('');
        setSelectedCondition('');
        setSearchTerm('');
        setPage(1);
    }

    async function exportProducts() {
        setIsExporting(true);
        setErrorMessage('');
        try {
            const rows = await fetchAllPages(
                async (params) => {
                    const response = await api.get('products/', {
                        params: {
                            ...params,
                            admin_view: 'true',
                            search: debouncedSearch.trim(),
                            category: selectedCategory,
                            status: selectedStatus,
                            condition: selectedCondition,
                        },
                    });
                    return response.data;
                },
            );
            downloadCsv('inventory-report', rows, [
                { header: 'Product ID', value: (product) => product.id },
                { header: 'Product', value: (product) => product.name },
                { header: 'Brand', value: (product) => product.brand },
                { header: 'Model', value: (product) => product.model },
                { header: 'Category', value: (product) => product.category_name },
                { header: 'Price', value: (product) => product.price },
                { header: 'Shipping charge', value: (product) => product.shipment_charge },
                { header: 'Condition', value: (product) => product.condition },
                { header: 'Status', value: (product) => product.status },
                { header: 'Created at', value: (product) => product.created_at },
            ]);
        } catch {
            setErrorMessage('We couldn’t download the inventory report.');
        } finally {
            setIsExporting(false);
        }
    }

    return (
        <div className="admin-page">
            <div className="admin-page-heading">
                <div><h2>Products</h2><p>Manage product listings and status.</p></div>
                <div className="admin-header-actions">
                    <button
                        type="button"
                        className="admin-secondary-button"
                        onClick={exportProducts}
                        disabled={isLoading || isExporting || pagination.count === 0}
                    >
                        {isExporting ? 'Preparing CSV…' : 'Download CSV'}
                    </button>
                    <Link className="admin-secondary-button" to="/admin/combo-offers">Manage combo offers</Link>
                    <Link className="admin-primary-button" to="/admin/products/new">Add product</Link>
                </div>
            </div>
            {location.state?.notice && <p className="admin-notice" role="status">{location.state.notice}</p>}
            {errorMessage && <p className="admin-error" role="alert">{errorMessage}</p>}
            <div className="admin-inventory-filters">
                <label className="admin-filter-search">Search products<input type="search" placeholder="Name, brand, or model" value={searchTerm} onChange={(event) => { setIsLoading(true); setSearchTerm(event.target.value); setPage(1); }} /></label>
                <label>Category<select value={selectedCategory} onChange={(event) => { setIsLoading(true); setSelectedCategory(event.target.value); setPage(1); }}><option value="">All categories</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
                <label>Status<select value={selectedStatus} onChange={(event) => { setIsLoading(true); setSelectedStatus(event.target.value); setPage(1); }}><option value="">All statuses</option><option value="draft">Draft</option><option value="active">Active</option><option value="sold">Sold</option><option value="archived">Archived or reserved</option></select></label>
                <label>Condition<select value={selectedCondition} onChange={(event) => { setIsLoading(true); setSelectedCondition(event.target.value); setPage(1); }}><option value="">All conditions</option><option value="like_new">Like new</option><option value="excellent">Excellent</option><option value="good">Good</option><option value="fair">Fair</option></select></label>
                <button type="button" className="admin-clear-filters" onClick={clearFilters}>Clear filters</button>
            </div>
            <div className="admin-table-card">
                <table><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Status</th><th>Actions</th></tr></thead>
                    <tbody>{products.map((product) => <tr key={product.id}><td><strong>{product.name}</strong><small>{product.brand} · {product.model}</small></td><td>{product.category_name || product.category?.name || '—'}</td><td>₹{Number(product.price || 0).toLocaleString('en-IN')}<br /><small style={{ color: Number(product.shipment_charge || 0) > 0 ? '#4f46e5' : '#059669', fontSize: '0.75rem', fontWeight: 500 }}>{Number(product.shipment_charge || 0) > 0 ? `+ ₹${Number(product.shipment_charge).toLocaleString('en-IN')} shipping` : 'Free shipping'}</small></td>
                        <td><select value={product.status} aria-label={`Status for ${product.name}`} onChange={(event) => handleStatusChange(product, event.target.value)}><option value="draft">Draft</option><option value="active">Active</option><option value="sold">Sold</option><option value="archived">Archived</option></select></td>
                        <td className="admin-product-actions"><Link className="admin-edit-button" to={`/admin/products/${product.id}/edit`}>Edit</Link><button type="button" className="admin-delete-button" onClick={() => handleDeleteProduct(product)}>Remove</button></td></tr>)}
                    </tbody>
                </table>
                {isLoading && <p className="admin-empty">Loading products…</p>}
                {!isLoading && !products.length && !errorMessage && <p className="admin-empty">No products match these filters.</p>}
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

export default AdminInventory;
