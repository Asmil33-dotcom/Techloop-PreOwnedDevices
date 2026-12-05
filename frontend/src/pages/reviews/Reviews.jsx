import { useEffect, useState } from 'react';
import { createReview, getAllReviews } from '../../services/reviewsService';
import { useAuth } from '../../context/useAuth';
import { useNotifications } from '../../context/NotificationContext';
import './Reviews.css';

function Reviews() {
  const { user, isAuthenticated, isAdmin, isCustomer } = useAuth();
  const { notify } = useNotifications();
  const isLoggedIn = Boolean(user || isAuthenticated || sessionStorage.getItem('access_token'));
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let isCurrentRequest = true;

    async function fetchReviews() {
      try {
        const data = await getAllReviews();
        if (isCurrentRequest) {
          setReviews(Array.isArray(data) ? data : data.results || []);
          setLoadError('');
        }
      } catch (error) {
        console.error('Failed to load store reviews:', error);
        if (isCurrentRequest) setLoadError('We couldn’t load customer reviews.');
      } finally {
        if (isCurrentRequest) setLoading(false);
      }
    }

    fetchReviews();
    return () => {
      isCurrentRequest = false;
    };
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!isLoggedIn) {
      notify('Please log in to submit a review.', 'error');
      return;
    }
    if (!comment.trim()) {
      notify('Please write a review comment.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const newReview = await createReview({ rating, comment: comment.trim() });
      setReviews((currentReviews) => [newReview, ...currentReviews]);
      setComment('');
      setRating(5);
      notify('Review submitted successfully!');
    } catch (error) {
      console.error('Failed to submit store review:', error);
      const responseData = error.response?.data;
      const responseMessage = typeof responseData === 'string'
        ? responseData
        : responseData && typeof responseData === 'object'
          ? Object.entries(responseData)
            .flatMap(([field, messages]) => {
              const fieldMessages = Array.isArray(messages) ? messages : [messages];
              return fieldMessages
                .filter((message) => typeof message === 'string')
                .map((message) => field === 'detail' || field === 'message'
                  ? message
                  : `${field}: ${message}`);
            })
            .join(' ')
          : '';
      const errorMessage = error.response?.status === 401
        ? 'Your login session is no longer valid. Please sign in again.'
        : responseMessage ||
          (!error.response
            ? 'Could not reach the server. Check your connection and try again.'
            : 'Could not submit the review. Please try again.');
      notify(errorMessage, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="store-reviews-section">
      <h1>Customer reviews</h1>
      <p>Read and share your experience with TechLoop.</p>

      <div className="reviews-container">
        <div className="reviews-list" aria-live="polite">
          {loading && <p>Loading reviews…</p>}
          {!loading && loadError && <p role="alert">{loadError}</p>}
          {!loading && !loadError && reviews.length === 0 && (
            <p className="no-reviews">No reviews yet. Be the first to share your experience.</p>
          )}
          {!loadError && reviews.map((review) => (
            <article className="review-item" key={review.id}>
              <div className="review-header">
                <span className="review-user">{review.user_name || 'Customer'}</span>
                <span className="review-stars" aria-label={`${review.rating} out of 5 stars`}>
                  {'★'.repeat(review.rating)}
                </span>
              </div>
              <div className="review-date">
                {new Date(review.created_at).toLocaleDateString()}
              </div>
              <p className="review-text">{review.comment}</p>
            </article>
          ))}
        </div>

        <div className="review-form-container">
          <h3>Write a Review</h3>
          {isCustomer ? (
            <form onSubmit={handleSubmit} className="review-form">
              <div className="form-group">
                <label id="store-review-rating-label">Rating</label>
                <div className="star-rating-input" role="group" aria-labelledby="store-review-rating-label">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      className={star <= rating ? 'active' : ''}
                      aria-label={`${star} star${star === 1 ? '' : 's'}`}
                      aria-pressed={star === rating}
                      onClick={() => setRating(star)}
                    >
                      ★
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="store-review-comment">Your Review</label>
                <textarea
                  id="store-review-comment"
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  placeholder="What has your experience with TechLoop been like?"
                  required
                />
              </div>

              <button type="submit" className="submit-review-btn" disabled={submitting}>
                {submitting ? 'Submitting…' : 'Submit Review'}
              </button>
            </form>
          ) : isAdmin ? (
            <p>Admin accounts can read reviews but cannot submit customer reviews.</p>
          ) : (
            <p>Please log in to leave a review.</p>
          )}
        </div>
      </div>
    </section>
  );
}

export default Reviews;
