import axiosClient from '../config/axiosClient';

const RATING_BASE_URL = '/api/ratings';

const ratingService = {
  // POST /api/ratings - Tạo đánh giá mới (payload: { orderItemId, accountId, score, comment })
  createRating(payload) {
    return axiosClient.post(RATING_BASE_URL, payload);
  },

  // PUT /api/ratings/{id} - Cập nhật đánh giá theo id (payload: { score, comment })
  updateRating(id, payload) {
    return axiosClient.put(`${RATING_BASE_URL}/${id}`, payload);
  },

  // GET /api/ratings/{id} - Lấy chi tiết đánh giá theo id
  getRatingById(id) {
    return axiosClient.get(`${RATING_BASE_URL}/${id}`);
  },

  // GET /api/ratings/order-item/{orderItemId} - Lấy đánh giá của một món cụ thể trong đơn hàng
  getRatingByOrderItemId(orderItemId) {
    return axiosClient.get(`${RATING_BASE_URL}/order-item/${orderItemId}`);
  },

  // GET /api/ratings/product/{productId} - Danh sách đánh giá phân trang theo sản phẩm
  getRatingsByProductId(
    productId,
    { page = 0, size = 10, sortBy = 'createdAt', sortDir = 'desc' } = {}
  ) {
    return axiosClient.get(`${RATING_BASE_URL}/product/${productId}`, {
      params: { page, size, sortBy, sortDir },
    });
  },

  // GET /api/ratings/product/{productId}/summary - Điểm trung bình và tổng lượt đánh giá
  getProductRatingSummary(productId) {
    return axiosClient.get(`${RATING_BASE_URL}/product/${productId}/summary`);
  },

  // GET /api/ratings/account/{accountId} - Danh sách đánh giá phân trang theo tài khoản
  getRatingsByAccountId(accountId, { page = 0, size = 10 } = {}) {
    return axiosClient.get(`${RATING_BASE_URL}/account/${accountId}`, {
      params: { page, size },
    });
  },

  // DELETE /api/ratings/{id} - Xóa đánh giá theo id
  deleteRating(id) {
    return axiosClient.delete(`${RATING_BASE_URL}/${id}`);
  },
};

export default ratingService;