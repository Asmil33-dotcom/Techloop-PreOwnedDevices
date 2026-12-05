import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDebounce } from '../../hooks/useDebounce';
import { getCategories, getProducts } from '../../services/productService';
import { addProductToCart } from '../../services/cartService';
import Pagination from '../../components/Pagination';
import { useNotifications } from '../../context/NotificationContext';
import { useWishlist } from '../../context/useWishlist';
import { useCart } from '../../context/useCart';
import { useAuth } from '../../context/useAuth';
import WishlistButton from '../../components/WishlistButton';
import './Products.css';

function getList(data) {
    if (Array.isArray(data)) {
        return data;
    }

    return Array.isArray(data?.results) ? data.results : [];
}

function formatCondition(condition) {
    if (!condition) return '';
    return condition
        .replace(/_/g, ' ')
        .replace(/^\w/, (letter) => letter.toUpperCase());
}

function formatPrice(price) {
    const value = Number(price);
    return Number.isFinite(value) ? `₹${value.toLocaleString('en-IN')}` : '';
}

function Products() {
    const navigate = useNavigate();
    const { notify } = useNotifications();
    const { isWishlisted, removeFromWishlist } = useWishlist();
    const { reloadCart } = useCart();
    const { isAdmin } = useAuth();
    const [products, setProducts] = useState([]);
    const [categories, setCategories] = useState([]);
    const [search, setSearch] = useState('');
    const [category, setCategory] = useState('');
    const [minimumPrice, setMinimumPrice] = useState('');
    const [maximumPrice, setMaximumPrice] = useState('');
    const [sortOrder, setSortOrder] = useState('newest');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [addingProductId, setAddingProductId] = useState(null);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(12);
    const [pagination, setPagination] = useState({ count: 0 });

    const debouncedSearch = useDebounce(search, 400);
    const debouncedMinPrice = useDebounce(minimumPrice, 400);
    const debouncedMaxPrice = useDebounce(maximumPrice, 400);

    useEffect(() => {
        let isCurrentRequest = true;
        getCategories()
            .then((categoryData) => {
                if (isCurrentRequest) setCategories(getList(categoryData));
            })
            .catch((loadError) => {
                if (!isCurrentRequest) return;
                console.error('Error loading categories:', loadError);
                setError('We couldn’t load products. Refresh the page to try again.');
            });

        return () => { isCurrentRequest = false; };
    }, []);

    useEffect(() => {
        let isCurrentRequest = true;

        getProducts({
            page,
            page_size: pageSize,
            search: debouncedSearch.trim(),
            category,
            min_price: debouncedMinPrice,
            max_price: debouncedMaxPrice,
            ordering: sortOrder === 'price-low'
                ? 'price'
                : sortOrder === 'price-high'
                    ? '-price'
                    : '-created_at'
        })
            .then((productData) => {
                if (!isCurrentRequest) return;
                setProducts(getList(productData));
                setPagination({ count: productData?.count ?? getList(productData).length });
            })
            .catch((loadError) => {
                if (!isCurrentRequest) return;
                console.error('Error loading products:', loadError);
                setError('We couldn’t load products. Refresh the page to try again.');
            })
            .finally(() => {
                if (isCurrentRequest) setLoading(false);
            });

        return () => { isCurrentRequest = false; };
    }, [page, pageSize, debouncedSearch, category, debouncedMinPrice, debouncedMaxPrice, sortOrder]);

    function startProductRequest() {
        setLoading(true);
        setError('');
    }

    function clearFilters() {
        startProductRequest();
        setSearch('');
        setCategory('');
        setMinimumPrice('');
        setMaximumPrice('');
        setSortOrder('newest');
        setPage(1);
    }

    async function handleAddToCart(product) {
        setAddingProductId(product.id);

        try {
            const result = await addProductToCart(product.id);
            if (!result.created) {
                notify(
                    result.renewed
                        ? 'Product reservation renewed.'
                        : 'This product is already in your cart.',
                    'info'
                );
                reloadCart();
                navigate('/cart');
                return;
            }
            reloadCart();
            setProducts((currentProducts) =>
                currentProducts.filter((item) => item.id !== product.id)
            );
            if (isWishlisted(product.id)) {
                try {
                    await removeFromWishlist(product.id, { notifyUser: false });
                } catch (wishlistError) {
                    console.error('Failed to remove carted product from wishlist:', wishlistError);
                    notify('Added to your cart, but we couldn’t remove it from your wishlist.', 'error');
                }
            }
            notify('Added to your cart.');
            navigate('/cart');
        } catch (cartError) {
            console.error('Failed to add product to cart:', cartError);
            notify(
                cartError.response?.data?.message ||
                cartError.response?.data?.detail ||
                'This product is no longer available.',
                'error'
            );
        } finally {
            setAddingProductId(null);
        }
    }

    return (
        <main className="products-page">
            <header className="products-heading">
                <h1>Shop pre-owned tech</h1>
                <p>Find quality devices at fair prices.</p>
            </header>

            <div className="product-filters">
                <input
                    type="search"
                    placeholder="Search products…"
                    aria-label="Search products"
                    value={search}
                    onChange={(event) => { startProductRequest(); setSearch(event.target.value); setPage(1); }}
                />

                <select
                    value={category}
                    onChange={(event) => { startProductRequest(); setCategory(event.target.value); setPage(1); }}
                    aria-label="Filter by category"
                >
                    <option value="">All categories</option>
                    {categories.map((item) => (
                        <option key={item.id} value={item.id}>
                            {item.name}
                        </option>
                    ))}
                </select>

                <input type="number" min="0" placeholder="Min price" aria-label="Minimum price" value={minimumPrice} onChange={(event) => { startProductRequest(); setMinimumPrice(event.target.value); setPage(1); }} />
                <input type="number" min="0" placeholder="Max price" aria-label="Maximum price" value={maximumPrice} onChange={(event) => { startProductRequest(); setMaximumPrice(event.target.value); setPage(1); }} />

                <select value={sortOrder} onChange={(event) => { startProductRequest(); setSortOrder(event.target.value); setPage(1); }} aria-label="Sort products">
                    <option value="newest">Newest first</option>
                    <option value="price-low">Price: low to high</option>
                    <option value="price-high">Price: high to low</option>
                </select>

                <button type="button" className="clear-product-filters" onClick={clearFilters}>Clear filters</button>
            </div>

            {loading && <p className="products-status">Loading products…</p>}
            {!loading && error && <p className="products-status products-error" role="alert">{error}</p>}

            {!loading && !error && (
                products.length > 0 ? (
                    <div className="products-grid">
                        {products.map((product) => {
                            const images = Array.isArray(product.images) ? product.images : [];
                            const image = images.find((item) => item.is_primary)?.image ||
                                images[0]?.image ||
                                '/placeholder.png';
                            const name = product.name || 'Product';
                            const condition = formatCondition(product.condition);
                            const price = formatPrice(product.price);
                            const description = [product.brand, product.model].filter(Boolean).join(' · ');

                            return (
                                <article className="product-card" key={product.id}>
                                    {product.id && (
                                        <Link
                                            to={`/products/${product.id}`}
                                            className="product-card-details-link"
                                            aria-label={`View details for ${name}`}
                                        />
                                    )}
                                    {product.id && (
                                        <WishlistButton productId={product.id} productName={name} />
                                    )}
                                    <img src={image} alt={name} loading="lazy" />
                                    <div className="product-info">
                                        <h2>{name}</h2>
                                        {description && <p>{description}</p>}
                                        {price && <h3>{price}</h3>}
                                        {condition && <span>{condition}</span>}
                                        {product.id && (
                                            <div className="product-card-actions">
                                                <Link to={`/products/${product.id}`} className="view-details-btn">
                                                    View details
                                                </Link>
                                                {!isAdmin && (
                                                    <button
                                                        type="button"
                                                        className="add-to-cart-btn"
                                                        onClick={() => handleAddToCart(product)}
                                                        disabled={addingProductId === product.id}
                                                    >
                                                        {addingProductId === product.id ? 'Adding…' : 'Add to cart'}
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                ) : (
                    <p className="products-status">No products match these filters.</p>
                )
            )}
            {!loading && !error && pagination.count > 0 && (
                <Pagination
                    page={page}
                    pageSize={pageSize}
                    count={pagination.count}
                    onPageChange={(nextPage) => { startProductRequest(); setPage(nextPage); }}
                    onPageSizeChange={(size) => { startProductRequest(); setPageSize(size); setPage(1); }}
                />
            )}
        </main>
    );
}

export default Products;
