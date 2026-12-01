import { useState, useEffect, useRef } from 'react';
import { getAllReviews, deleteReview } from '../../../services/reviewsService';
import { useNotifications } from '../../../context/NotificationContext';
import Pagination from '../../../components/Pagination';
import './Reviews.css';

const AdminReviews = () => {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reviewToDelete, setReviewToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const [pagination, setPagination] = useState({ count: 0 });
  const { notify } = useNotifications();
  const cancelDeleteButtonRef = useRef(null);

  useEffect(() => {
    let isCurrentRequest = true;
    setLoading(true);
    getAllReviews({ page, page_size: pageSize })
      .then((data) => {
        if (!isCurrentRequest) return;
        const list = Array.isArray(data) ? data : data.results || [];
        setReviews(list);
        setPagination({ count: data?.count ?? list.length });
      })
      .catch((error) => {
        if (!isCurrentRequest) return;
        console.error('Failed to fetch reviews:', error);
        notify('Failed to load reviews.', 'error');
      })
      .finally(() => {
        if (isCurrentRequest) setLoading(false);
      });

    return () => { isCurrentRequest = false; };
  }, [page, pageSize, notify]);

  useEffect(() => {
    if (reviewToDelete) cancelDeleteButtonRef.current?.focus();
  }, [reviewToDelete]);

  const handleDelete = (review) => {
    setReviewToDelete(review);
  };

  const confirmDelete = async () => {
    if (!reviewToDelete || isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteReview(reviewToDelete.id);
      setReviews((currentReviews) => currentReviews.filter((item) => item.id !== reviewToDelete.id));
      setPagination((current) => ({ count: Math.max(0, current.count - 1) }));
      if (reviews.length === 1 && page > 1) setPage(page - 1);
      setReviewToDelete(null);
      notify('Review deleted successfully.');
    } catch (error) {
      console.error('Failed to delete review:', error);
      notify('Failed to delete review.', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="admin-reviews">
      <div className="admin-card">
        <div className="admin-card-heading">
          <div>
            <h2>Manage Reviews</h2>
            <p>View and manage customer feedback.</p>
          </div>
        </div>

        {loading ? (
          <p>Loading reviews...</p>
        ) : reviews.length === 0 ? (
          <p className="admin-empty">No reviews found.</p>
        ) : (
          <div className="admin-table-wrapper">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Rating</th>
                  <th>Comment</th>
                  <th>Date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {reviews.map((review) => {
                  const comment = review.comment || '';

                  return (
                    <tr key={review.id}>
                      <td>{review.user_email || 'Email unavailable'}</td>
                      <td>
                        <span className="rating-badge">
                          {'★'.repeat(review.rating)}
                        </span>
                      </td>
                      <td className="comment-cell" title={comment}>
                        {comment.length > 50 ? comment.substring(0, 50) + '...' : comment || 'No comment provided'}
                      </td>
                      <td>{new Date(review.created_at).toLocaleDateString()}</td>
                      <td>
                        <button
                          type="button"
                          className="admin-delete-btn"
                          onClick={() => handleDelete(review)}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!loading && pagination.count > 0 && (
          <Pagination
            page={page}
            pageSize={pageSize}
            count={pagination.count}
            onPageChange={(nextPage) => setPage(nextPage)}
            onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
          />
        )}
      </div>

      {reviewToDelete && (
        <div
          className="admin-confirm-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isDeleting) setReviewToDelete(null);
          }}
        >
          <section
            className="admin-confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-review-title"
            aria-describedby="delete-review-description"
          >
            <h2 id="delete-review-title">Delete review?</h2>
            <p id="delete-review-description">
              Delete the review from <strong>{reviewToDelete.user_email || reviewToDelete.user_name || 'this customer'}</strong>?
              This action cannot be undone.
            </p>
            <div className="admin-confirm-actions">
              <button
                ref={cancelDeleteButtonRef}
                type="button"
                className="admin-confirm-cancel"
                onClick={() => setReviewToDelete(null)}
                disabled={isDeleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="admin-delete-btn"
                onClick={confirmDelete}
                disabled={isDeleting}
              >
                {isDeleting ? 'Deleting…' : 'Delete review'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

export default AdminReviews;
