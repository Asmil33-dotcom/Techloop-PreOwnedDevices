import api from './api';

export const getTopRatedReviews = async () => {
  const response = await api.get('reviews/top-rated/');
  return response.data;
};

export const createReview = async (reviewData) => {
  const response = await api.post('reviews/', reviewData);
  return response.data;
};

export const deleteReview = async (reviewId) => {
  const response = await api.delete(`reviews/${reviewId}/`);
  return response.data;
};

export const getAllReviews = async (params = { page_size: 100 }) => {
  const response = await api.get('reviews/', { params });
  return response.data;
};
