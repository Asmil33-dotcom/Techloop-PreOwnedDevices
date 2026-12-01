import './Pagination.css';

function Pagination({ page, pageSize, count, onPageChange, onPageSizeChange }) {
    const pageCount = Math.max(1, Math.ceil(count / pageSize));
    const firstVisiblePage = Math.max(1, page - 2);
    const lastVisiblePage = Math.min(pageCount, page + 2);
    const pages = Array.from(
        { length: lastVisiblePage - firstVisiblePage + 1 },
        (_, index) => firstVisiblePage + index
    );
    const firstItem = count ? (page - 1) * pageSize + 1 : 0;
    const lastItem = Math.min(page * pageSize, count);

    return (
        <div className="pagination">
            <label className="pagination-size">
                Rows per page
                <select
                    value={pageSize}
                    onChange={(event) => onPageSizeChange(Number(event.target.value))}
                >
                    {[12, 24, 48].map((size) => (
                        <option key={size} value={size}>{size}</option>
                    ))}
                </select>
            </label>
            <span className="pagination-summary">
                Showing {firstItem}–{lastItem} of {count}
            </span>
            {pageCount > 1 && (
                <nav className="pagination-controls" aria-label="Pagination">
                    <button
                        type="button"
                        onClick={() => onPageChange(page - 1)}
                        disabled={page === 1}
                        aria-label="Go to previous page"
                    >
                        Previous
                    </button>
                    {firstVisiblePage > 1 && (
                        <>
                            <button type="button" onClick={() => onPageChange(1)}>1</button>
                            {firstVisiblePage > 2 && <span aria-hidden="true">…</span>}
                        </>
                    )}
                    {pages.map((pageNumber) => (
                        <button
                            type="button"
                            key={pageNumber}
                            onClick={() => onPageChange(pageNumber)}
                            aria-current={pageNumber === page ? 'page' : undefined}
                        >
                            {pageNumber}
                        </button>
                    ))}
                    {lastVisiblePage < pageCount && (
                        <>
                            {lastVisiblePage < pageCount - 1 && <span aria-hidden="true">…</span>}
                            <button type="button" onClick={() => onPageChange(pageCount)}>{pageCount}</button>
                        </>
                    )}
                    <button
                        type="button"
                        onClick={() => onPageChange(page + 1)}
                        disabled={page === pageCount}
                        aria-label="Go to next page"
                    >
                        Next
                    </button>
                </nav>
            )}
        </div>
    );
}

export default Pagination;
