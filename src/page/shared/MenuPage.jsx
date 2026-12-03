import { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Coffee,
  Search,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  MessageSquare,
  X,
  AlertCircle,
  Plus,
  Minus,
  ShoppingBag,
  Trash2,
  CalendarCheck,
  RotateCcw,
  Star,
  Edit3,
  Send,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import axiosClient from '../../config/axiosClient';
import categoryService from '../../service/categoryService';
import productService from '../../service/productService';
import ratingService from '../../service/ratingService';
import useAuth from '../../hook/useAuth';

const CART_STORAGE_KEY = 'cf_menu_selection';
const QUICK_NOTES = ['Ít đá', 'Ít đường', 'Không đường', 'Nhiều sữa', 'Đá riêng'];
const RATINGS_PER_PAGE = 3;

const formatPrice = (price) => {
  if (price == null || isNaN(price)) return '0 ₫';
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
  }).format(Number(price));
};

const formatDateTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

const resolveAccountId = (user) => {
  const fromAuth = user?.accountId ?? user?.id ?? user?.account?.id;
  if (fromAuth != null && !isNaN(Number(fromAuth))) return Number(fromAuth);

  try {
    const rawUser = localStorage.getItem('user');
    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      const id = parsed?.accountId ?? parsed?.id ?? parsed?.account?.id;
      if (id != null && !isNaN(Number(id))) return Number(id);
    }
    const rawAccountId = localStorage.getItem('accountId');
    if (rawAccountId && !isNaN(Number(rawAccountId))) return Number(rawAccountId);
  } catch {
    // Bỏ qua lỗi đọc storage
  }
  return null;
};

const StarRow = ({ value = 0, onChange, size = 'sm' }) => {
  const interactive = typeof onChange === 'function';
  const iconCls = size === 'lg' ? 'w-5 h-5' : 'w-3.5 h-3.5';

  return (
    <div className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => {
        const active = star <= Math.round(Number(value) || 0);
        if (interactive) {
          return (
            <button
              key={star}
              type="button"
              onClick={() => onChange(star)}
              className="p-0.5 cursor-pointer transition-transform hover:scale-110"
              aria-label={`Đánh giá ${star} sao`}
            >
              <Star
                className={`${iconCls} ${
                  active ? 'fill-amber-400 text-amber-400' : 'text-stone-300'
                }`}
              />
            </button>
          );
        }
        return (
          <Star
            key={star}
            className={`${iconCls} ${
              active ? 'fill-amber-400 text-amber-400' : 'text-stone-300'
            }`}
          />
        );
      })}
    </div>
  );
};

// Component Rating: kiểm tra đã mua hàng (COMPLETED) để mở form đánh giá & hiển thị 3 đánh giá/trang
const ProductRatingBlock = ({
  productId,
  currentAccountId,
  isAuthenticated,
  onRatingChange,
}) => {
  const [summary, setSummary] = useState({ averageScore: 0, totalRatings: 0 });
  const [ratings, setRatings] = useState([]);
  const [ratingPage, setRatingPage] = useState(0);
  const [ratingPageInfo, setRatingPageInfo] = useState({
    totalPages: 0,
    first: true,
    last: true,
  });

  const [checkingPurchase, setCheckingPurchase] = useState(false);
  const [eligibleItems, setEligibleItems] = useState([]);
  const [totalPurchasedCount, setTotalPurchasedCount] = useState(0);
  const [selectedOrderItemId, setSelectedOrderItemId] = useState('');

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const [score, setScore] = useState(5);
  const [comment, setComment] = useState('');
  const [editingId, setEditingId] = useState(null);

  const loadSummary = useCallback(async () => {
    if (!productId) return;
    const summaryRes = await ratingService
      .getProductRatingSummary(productId)
      .catch(() => null);

    if (summaryRes?.result) {
      const nextSummary = {
        averageScore: Number(summaryRes.result.averageScore || 0),
        totalRatings: Number(summaryRes.result.totalRatings || 0),
      };
      setSummary(nextSummary);
      onRatingChange?.(productId, nextSummary);
    } else {
      const emptySummary = { averageScore: 0, totalRatings: 0 };
      setSummary(emptySummary);
      onRatingChange?.(productId, emptySummary);
    }
  }, [productId, onRatingChange]);

  const loadRatings = useCallback(
    async (targetPage = ratingPage) => {
      if (!productId) return;
      setLoading(true);
      try {
        const pageRes = await ratingService
          .getRatingsByProductId(productId, {
            page: targetPage,
            size: RATINGS_PER_PAGE,
            sortBy: 'createdAt',
            sortDir: 'desc',
          })
          .catch(() => null);

        const pageData = pageRes?.result;
        const list = pageData?.content;
        setRatings(Array.isArray(list) ? list : []);
        setRatingPageInfo({
          totalPages: pageData?.totalPages ?? 0,
          first: pageData?.first ?? targetPage === 0,
          last: pageData?.last ?? true,
        });
      } finally {
        setLoading(false);
      }
    },
    [productId, ratingPage]
  );

  const checkPurchaseEligibility = useCallback(async () => {
    if (!productId || !isAuthenticated || !currentAccountId) {
      setEligibleItems([]);
      setTotalPurchasedCount(0);
      setSelectedOrderItemId('');
      return;
    }

    setCheckingPurchase(true);
    try {
      const [ordersRes, myRatingsRes] = await Promise.all([
        axiosClient
          .get('/api/orders', {
            params: {
              customerAccountId: currentAccountId,
              status: 'COMPLETED',
              page: 0,
              size: 50,
            },
          })
          .catch(() => null),
        ratingService
          .getRatingsByAccountId(currentAccountId, { page: 0, size: 100 })
          .catch(() => null),
      ]);

      const rawOrders = ordersRes?.result?.content ?? ordersRes?.result ?? [];
      const orders = Array.isArray(rawOrders) ? rawOrders : [];

      const matchedItems = [];
      for (const order of orders) {
        if (String(order?.status || '').toUpperCase() !== 'COMPLETED') continue;
        const items = order?.items ?? order?.orderItems ?? [];
        for (const item of items) {
          const itemProductId = item?.productId ?? item?.product?.id;
          if (Number(itemProductId) === Number(productId) && item?.id != null) {
            matchedItems.push({
              orderItemId: Number(item.id),
              orderId: order.id,
              orderCode: order.orderCode || `#${order.id}`,
              quantity: item.quantity ?? 1,
              createdAt: order.createdAt,
            });
          }
        }
      }

      const rawMyRatings = myRatingsRes?.result?.content ?? myRatingsRes?.result ?? [];
      const ratedOrderItemIds = new Set(
        (Array.isArray(rawMyRatings) ? rawMyRatings : [])
          .map((r) => Number(r.orderItemId))
          .filter((id) => !isNaN(id))
      );

      const unrated = matchedItems.filter(
        (item) => !ratedOrderItemIds.has(item.orderItemId)
      );

      setTotalPurchasedCount(matchedItems.length);
      setEligibleItems(unrated);
      setSelectedOrderItemId(unrated.length > 0 ? String(unrated[0].orderItemId) : '');
    } finally {
      setCheckingPurchase(false);
    }
  }, [productId, isAuthenticated, currentAccountId]);

  useEffect(() => {
    setRatingPage(0);
    setEditingId(null);
    setScore(5);
    setComment('');
    setFeedback({ type: '', text: '' });
    loadSummary();
    checkPurchaseEligibility();
  }, [productId, loadSummary, checkPurchaseEligibility]);

  useEffect(() => {
    loadRatings(ratingPage);
  }, [productId, ratingPage, loadRatings]);

  const handleSubmitRating = async (e) => {
    e.preventDefault();
    if (!currentAccountId) {
      setFeedback({ type: 'error', text: 'Vui lòng đăng nhập để đánh giá.' });
      return;
    }

    setSubmitting(true);
    setFeedback({ type: '', text: '' });
    try {
      if (editingId) {
        await ratingService.updateRating(editingId, {
          score: Number(score),
          comment: comment.trim() || null,
        });
        setFeedback({ type: 'success', text: 'Đã cập nhật đánh giá của bạn.' });
        setEditingId(null);
        setScore(5);
        setComment('');
        await Promise.all([loadSummary(), loadRatings(ratingPage)]);
      } else {
        if (!selectedOrderItemId) {
          setFeedback({
            type: 'error',
            text: 'Bạn chưa có đơn hàng hoàn tất khả dụng để đánh giá món này.',
          });
          return;
        }

        await ratingService.createRating({
          orderItemId: Number(selectedOrderItemId),
          accountId: Number(currentAccountId),
          score: Number(score),
          comment: comment.trim() || null,
        });

        setFeedback({ type: 'success', text: 'Cảm ơn bạn đã gửi đánh giá món!' });
        setScore(5);
        setComment('');
        setRatingPage(0);
        await Promise.all([
          loadSummary(),
          loadRatings(0),
          checkPurchaseEligibility(),
        ]);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Không thể lưu đánh giá.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEdit = (item) => {
    setEditingId(item.id);
    setScore(Number(item.score) || 5);
    setComment(item.comment || '');
    setFeedback({ type: '', text: '' });
  };

  const handleDeleteRating = async (id) => {
    setSubmitting(true);
    setFeedback({ type: '', text: '' });
    try {
      await ratingService.deleteRating(id);
      if (editingId === id) {
        setEditingId(null);
        setScore(5);
        setComment('');
      }
      setFeedback({ type: 'success', text: 'Đã xóa đánh giá.' });
      await Promise.all([loadSummary(), checkPurchaseEligibility()]);
      if (ratings.length === 1 && ratingPage > 0) {
        setRatingPage((p) => p - 1);
      } else {
        await loadRatings(ratingPage);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Không thể xóa đánh giá.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const canPostNew =
    isAuthenticated && currentAccountId && eligibleItems.length > 0;

  return (
    <div className="pt-5 border-t border-stone-200 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <h4 className="text-base font-extrabold text-stone-800">
            Đánh giá từ khách hàng
          </h4>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-50 border border-amber-200/80">
            <span className="text-sm font-extrabold text-amber-800">
              {summary.averageScore.toFixed(1)}
            </span>
            <StarRow value={summary.averageScore} />
            <span className="text-xs text-stone-600">
              ({summary.totalRatings} lượt)
            </span>
          </div>
        </div>

        {ratingPageInfo.totalPages > 1 && (
          <div className="inline-flex items-center gap-1.5">
            <span className="text-xs font-semibold text-stone-500 mr-1">
              Trang {ratingPage + 1}/{ratingPageInfo.totalPages}
            </span>
            <button
              type="button"
              disabled={ratingPageInfo.first || loading}
              onClick={() => setRatingPage((p) => Math.max(0, p - 1))}
              className="p-1.5 rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-amber-50 hover:border-amber-300 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
              aria-label="3 đánh giá trước"
              title="3 đánh giá trước"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={ratingPageInfo.last || loading}
              onClick={() => setRatingPage((p) => p + 1)}
              className="p-1.5 rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-amber-50 hover:border-amber-300 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
              aria-label="3 đánh giá tiếp theo"
              title="3 đánh giá tiếp theo"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {feedback.text && (
        <div
          className={`px-3.5 py-2.5 rounded-xl text-xs font-medium border ${
            feedback.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {checkingPurchase ? (
        <div className="h-14 rounded-xl bg-stone-100 animate-pulse" />
      ) : editingId || canPostNew ? (
        <form
          onSubmit={handleSubmitRating}
          className="p-4 rounded-2xl bg-amber-50/50 border border-amber-200/80 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                {editingId
                  ? 'Chỉnh sửa đánh giá của bạn'
                  : 'Bạn đã mua món này • Viết đánh giá'}
              </span>
            </div>
            <StarRow value={score} onChange={setScore} size="lg" />
          </div>

          {!editingId && eligibleItems.length > 1 && (
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-stone-600 shrink-0">
                Chọn đơn hàng:
              </label>
              <select
                value={selectedOrderItemId}
                onChange={(e) => setSelectedOrderItemId(e.target.value)}
                className="flex-1 px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-xs text-stone-700 focus:outline-none focus:ring-2 focus:ring-amber-600"
              >
                {eligibleItems.map((item) => (
                  <option key={item.orderItemId} value={item.orderItemId}>
                    Đơn {item.orderCode} (SL: {item.quantity})
                  </option>
                ))}
              </select>
            </div>
          )}

          <textarea
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Chia sẻ cảm nhận của bạn về hương vị, độ ngọt, chất lượng món..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-600"
          />

          <div className="flex items-center justify-between gap-2">
            {!editingId && eligibleItems[0] && (
              <span className="text-[11px] text-stone-500">
                Áp dụng cho đơn <strong>{eligibleItems[0].orderCode}</strong>
              </span>
            )}
            <div className="flex items-center gap-2 ml-auto">
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setScore(5);
                    setComment('');
                  }}
                  className="px-3.5 py-1.5 rounded-xl border border-stone-300 bg-white text-xs font-semibold text-stone-700 cursor-pointer"
                >
                  Hủy
                </button>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:bg-stone-300 text-white text-xs font-bold cursor-pointer shadow-2xs"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {submitting
                    ? 'Đang gửi...'
                    : editingId
                    ? 'Cập nhật đánh giá'
                    : 'Gửi đánh giá'}
                </span>
              </button>
            </div>
          </div>
        </form>
      ) : !isAuthenticated ? (
        <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200/80 text-xs text-stone-600">
          <Lock className="w-3.5 h-3.5 text-stone-400 shrink-0" />
          <span>Đăng nhập và hoàn tất đơn hàng có món này để gửi đánh giá.</span>
        </div>
      ) : totalPurchasedCount > 0 ? (
        <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-xs text-emerald-800">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            Bạn đã đánh giá tất cả đơn hàng hoàn tất của món này. Mua đơn mới để tiếp tục đánh giá nhé!
          </span>
        </div>
      ) : (
        <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200/80 text-xs text-stone-500">
          <ShoppingBag className="w-3.5 h-3.5 text-stone-400 shrink-0" />
          <span>Bạn cần mua và nhận hàng thành công món này để viết đánh giá.</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-2.5">
          {[...Array(RATINGS_PER_PAGE)].map((_, i) => (
            <div key={i} className="h-14 rounded-xl bg-stone-100 animate-pulse" />
          ))}
        </div>
      ) : ratings.length === 0 ? (
        <p className="text-xs text-stone-400 text-center py-4 bg-stone-50/60 rounded-xl border border-dashed border-stone-200">
          Chưa có đánh giá nào cho món này. Hãy là người đầu tiên trải nghiệm và nhận xét!
        </p>
      ) : (
        <div className="divide-y divide-stone-100 rounded-2xl border border-stone-200/80 bg-stone-50/40 px-4 py-1">
          {ratings.map((item) => {
            const isOwner =
              currentAccountId != null &&
              Number(item.accountId) === Number(currentAccountId);

            return (
              <div key={item.id} className="py-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-bold text-stone-800 truncate">
                      {item.accountEmail || `Khách hàng #${item.accountId}`}
                    </span>
                    <StarRow value={item.score} />
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.createdAt && (
                      <span className="text-[11px] text-stone-400">
                        {formatDateTime(item.createdAt)}
                      </span>
                    )}
                    {isOwner && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(item)}
                          className="p-1 rounded-lg text-stone-500 hover:text-amber-800 hover:bg-amber-50 cursor-pointer"
                          title="Sửa đánh giá"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleDeleteRating(item.id)}
                          className="p-1 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          title="Xóa đánh giá"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {item.comment && (
                  <p className="text-xs text-stone-600 leading-relaxed">{item.comment}</p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

const SafeImage = ({ src, alt, className, fallbackClassName, iconClassName = 'w-12 h-12' }) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (!src || hasError) {
    return (
      <div
        className={
          fallbackClassName ||
          'w-full h-full flex items-center justify-center bg-gradient-to-br from-amber-50 via-stone-100 to-amber-100/60 text-amber-800/45'
        }
      >
        <Coffee className={iconClassName} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      onError={() => setHasError(true)}
      className={className}
    />
  );
};

const loadInitialCart = () => {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const MenuPage = () => {
  const { isAuthenticated, user } = useAuth();
  const currentAccountId = resolveAccountId(user);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const categoryParam = searchParams.get('categoryId');
  const selectedCategoryId =
    categoryParam && !isNaN(Number(categoryParam)) ? Number(categoryParam) : null;

  // Danh mục (GET /api/categories/active)
  const [categories, setCategories] = useState([]);
  const [loadingCategories, setLoadingCategories] = useState(true);

  // Sản phẩm & bộ lọc (GET /api/products)
  const [products, setProducts] = useState([]);
  const [ratingSummaries, setRatingSummaries] = useState({});
  const [keywordInput, setKeywordInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [sortOption, setSortOption] = useState('createdAt,desc');
  const [page, setPage] = useState(0);
  const [pageInfo, setPageInfo] = useState({
    totalPages: 0,
    totalElements: 0,
    first: true,
    last: true,
  });

  const [loadingProducts, setLoadingProducts] = useState(true);
  const [error, setError] = useState('');

  // Modal chi tiết & tùy chỉnh món (kèm component Rating)
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [modalQty, setModalQty] = useState(1);
  const [modalNote, setModalNote] = useState('');

  // Khay chọn món (giỏ tạm tính)
  const [cartItems, setCartItems] = useState(loadInitialCart);
  const [isCartOpen, setIsCartOpen] = useState(false);

  const handleProductRatingSummaryChange = useCallback((productId, nextSummary) => {
    setRatingSummaries((prev) => ({
      ...prev,
      [productId]: {
        averageScore: Number(nextSummary?.averageScore || 0),
        totalRatings: Number(nextSummary?.totalRatings || 0),
      },
    }));
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems));
    } catch {
      // Bỏ qua nếu bộ nhớ trình duyệt đầy
    }
  }, [cartItems]);

  // 1. Lấy danh sách danh mục hoạt động
  useEffect(() => {
    const fetchCategories = async () => {
      setLoadingCategories(true);
      try {
        const res = await categoryService.getActiveCategories();
        const list = Array.isArray(res?.result) ? res.result : [];
        const sorted = [...list].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
        setCategories(sorted);
      } catch (err) {
        console.error('Lỗi tải danh mục:', err);
      } finally {
        setLoadingCategories(false);
      }
    };

    fetchCategories();
  }, []);

  // 2. Lấy danh sách sản phẩm phân trang & lọc + summary sao cho từng món
  const fetchProducts = useCallback(async () => {
    setLoadingProducts(true);
    setError('');

    const [sortBy, sortDir] = sortOption.split(',');
    const params = {
      page,
      size: 12,
      sortBy,
      sortDir,
    };

    if (keyword.trim()) params.keyword = keyword.trim();
    if (selectedCategoryId) params.categoryId = selectedCategoryId;
    if (onlyAvailable) params.isAvailable = true;

    try {
      const res = await productService.getAllProducts(params);
      const pageData = res?.result;
      const list = Array.isArray(pageData?.content) ? pageData.content : [];

      setProducts(list);
      setPageInfo({
        totalPages: pageData?.totalPages ?? 0,
        totalElements: pageData?.totalElements ?? 0,
        first: pageData?.first ?? true,
        last: pageData?.last ?? true,
      });

      if (list.length > 0) {
        const entries = await Promise.all(
          list.map(async (prod) => {
            const summaryRes = await ratingService
              .getProductRatingSummary(prod.id)
              .catch(() => null);
            return [
              prod.id,
              {
                averageScore: Number(summaryRes?.result?.averageScore || 0),
                totalRatings: Number(summaryRes?.result?.totalRatings || 0),
              },
            ];
          })
        );
        setRatingSummaries(Object.fromEntries(entries));
      } else {
        setRatingSummaries({});
      }
    } catch (err) {
      setError(err?.message || 'Không thể tải danh sách thực đơn.');
    } finally {
      setLoadingProducts(false);
    }
  }, [page, keyword, selectedCategoryId, onlyAvailable, sortOption]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  const handleSelectCategory = (categoryId) => {
    const nextParams = new URLSearchParams(searchParams);
    if (categoryId) {
      nextParams.set('categoryId', String(categoryId));
    } else {
      nextParams.delete('categoryId');
    }
    setSearchParams(nextParams);
    setPage(0);
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setKeyword(keywordInput);
    setPage(0);
  };

  const handleResetFilters = () => {
    setKeywordInput('');
    setKeyword('');
    setOnlyAvailable(false);
    setSortOption('createdAt,desc');
    setSearchParams({});
    setPage(0);
  };

  const openProductModal = (product) => {
    setSelectedProduct(product);
    setModalQty(1);
    setModalNote('');
  };

  const addToCart = (product, quantity = 1, note = '') => {
    if (!product?.isAvailable) return;
    const cleanNote = note.trim();
    const itemKey = `${product.id}__${cleanNote}`;

    setCartItems((prev) => {
      const existingIndex = prev.findIndex((item) => item.key === itemKey);
      if (existingIndex > -1) {
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + quantity,
        };
        return updated;
      }

      return [
        ...prev,
        {
          key: itemKey,
          productId: product.id,
          name: product.name,
          basePrice: Number(product.basePrice) || 0,
          imageUrl: product.imageUrl || '',
          categoryName: product.categoryName || '',
          quantity,
          note: cleanNote,
        },
      ];
    });
  };

  const updateCartQuantity = (key, delta) => {
    setCartItems((prev) =>
      prev
        .map((item) =>
          item.key === key ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const removeCartItem = (key) => {
    setCartItems((prev) => prev.filter((item) => item.key !== key));
  };

  const clearCart = () => {
    setCartItems([]);
  };

  const totalCartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const totalCartAmount = cartItems.reduce(
    (sum, item) => sum + item.basePrice * item.quantity,
    0
  );

  const handleAskAi = (message) => {
    setSelectedProduct(null);
    setIsCartOpen(false);

    if (!isAuthenticated) {
      navigate('/login', {
        state: { message: 'Vui lòng đăng nhập để trò chuyện với trợ lý AI.' },
      });
      return;
    }

    window.dispatchEvent(
      new CustomEvent('open-coffee-chat', {
        detail: { message },
      })
    );
  };

  const handleAskAiAboutCart = () => {
    if (cartItems.length === 0) return;
    const summary = cartItems
      .map(
        (item) =>
          `${item.quantity}x ${item.name}${item.note ? ` (${item.note})` : ''}`
      )
      .join(', ');

    handleAskAi(
      `Mình đang chọn các món sau: ${summary} (tạm tính ${formatPrice(
        totalCartAmount
      )}). Tư vấn giúp mình xem kết hợp vậy hợp lý chưa hoặc có ưu đãi nào áp dụng được không nhé!`
    );
  };

  const hasActiveFilters =
    Boolean(keyword.trim()) || selectedCategoryId !== null || onlyAvailable;

  return (
    <div className="space-y-6 pb-16">
      {/* 1. Đầu trang Thực đơn */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-stone-950 via-stone-900 to-amber-950 text-white p-6 sm:p-8 shadow-md border border-stone-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-amber-500/15 blur-3xl pointer-events-none" />

        <div className="relative z-10 space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 bg-amber-500/15 border border-amber-400/25 px-3 py-1 rounded-full">
            <Coffee className="w-3.5 h-3.5 text-amber-400" />
            <span>Thực đơn CoffeeHouse</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Khám phá đồ uống & bánh ngọt
          </h1>
          <p className="text-sm text-stone-300 max-w-2xl">
            Lọc nhanh theo nhóm món, bấm vào món để xem đánh giá và tùy chỉnh ghi chú pha chế
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCartOpen(true)}
          className="relative z-10 inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-sm font-bold transition-all shadow-md shrink-0 cursor-pointer"
        >
          <ShoppingBag className="w-4 h-4 stroke-[2.2]" />
          <span>Khay chọn món</span>
          <span className="px-2 py-0.5 rounded-full text-xs font-extrabold bg-stone-950 text-amber-300">
            {totalCartCount}
          </span>
        </button>
      </div>

      {/* 2. Thanh lọc Danh mục (GET /api/categories/active) */}
      <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
        {loadingCategories ? (
          [...Array(5)].map((_, idx) => (
            <div
              key={idx}
              className="h-10 w-28 rounded-2xl bg-stone-200 animate-pulse shrink-0"
            />
          ))
        ) : (
          <>
            <button
              type="button"
              onClick={() => handleSelectCategory(null)}
              className={`px-4 py-2.5 rounded-2xl text-sm font-semibold transition-all shrink-0 cursor-pointer ${
                selectedCategoryId === null
                  ? 'bg-amber-700 text-white shadow-sm'
                  : 'bg-white text-stone-700 border border-stone-200/90 hover:border-amber-400 hover:text-amber-800 shadow-2xs'
              }`}
            >
              Tất cả ({pageInfo.totalElements})
            </button>

            {categories.map((cat) => {
              const isSelected = selectedCategoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleSelectCategory(cat.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-sm font-semibold transition-all shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-amber-700 text-white shadow-sm'
                      : 'bg-white text-stone-700 border border-stone-200/90 hover:border-amber-400 hover:text-amber-800 shadow-2xs'
                  }`}
                >
                  {cat.imageUrl && (
                    <span className="w-5 h-5 rounded-full overflow-hidden shrink-0 border border-white/40">
                      <SafeImage
                        src={cat.imageUrl}
                        alt={cat.name}
                        className="w-full h-full object-cover"
                        iconClassName="w-3 h-3"
                      />
                    </span>
                  )}
                  <span>{cat.name}</span>
                </button>
              );
            })}
          </>
        )}
      </div>

      {/* 3. Thanh tìm kiếm, lọc trạng thái & sắp xếp */}
      <div className="bg-white p-4 rounded-2xl border border-stone-200/90 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <form onSubmit={handleSearchSubmit} className="flex-1 flex items-center gap-2">
          <div className="relative flex-1 max-w-md">
            <input
              type="text"
              value={keywordInput}
              onChange={(e) => setKeywordInput(e.target.value)}
              placeholder="Tìm tên đồ uống, bánh ngọt..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600 focus:border-transparent"
            />
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          </div>

          <button
            type="submit"
            className="px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            Tìm
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl text-xs font-semibold text-stone-600 hover:bg-stone-100 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Đặt lại</span>
            </button>
          )}
        </form>

        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 text-sm font-medium text-stone-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyAvailable}
              onChange={(e) => {
                setOnlyAvailable(e.target.checked);
                setPage(0);
              }}
              className="rounded border-stone-300 text-amber-700 focus:ring-amber-600"
            />
            <span>Chỉ hiện món còn hàng</span>
          </label>

          <div className="flex items-center gap-1.5">
            <SlidersHorizontal className="w-4 h-4 text-stone-400" />
            <select
              value={sortOption}
              onChange={(e) => {
                setSortOption(e.target.value);
                setPage(0);
              }}
              className="px-3 py-2 rounded-xl border border-stone-300 text-sm text-stone-700 bg-white focus:outline-none focus:ring-2 focus:ring-amber-600 cursor-pointer"
            >
              <option value="createdAt,desc">Mới nhất</option>
              <option value="basePrice,asc">Giá thấp đến cao</option>
              <option value="basePrice,desc">Giá cao đến thấp</option>
              <option value="name,asc">Tên A - Z</option>
            </select>
          </div>
        </div>
      </div>

      {/* Thông báo lỗi */}
      {error && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 4. Lưới toàn bộ sản phẩm */}
      {loadingProducts ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[...Array(8)].map((_, idx) => (
            <div
              key={idx}
              className="bg-white rounded-2xl border border-stone-200 overflow-hidden animate-pulse"
            >
              <div className="h-52 bg-stone-200" />
              <div className="p-4 space-y-2.5">
                <div className="h-3 bg-stone-200 rounded w-1/3" />
                <div className="h-4 bg-stone-200 rounded w-3/4" />
                <div className="h-3 bg-stone-200 rounded w-full" />
                <div className="h-8 bg-stone-200 rounded w-full mt-3" />
              </div>
            </div>
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="bg-white rounded-2xl border border-stone-200/90 py-16 px-4 text-center shadow-2xs">
          <Coffee className="w-12 h-12 text-stone-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-stone-800">Không tìm thấy món phù hợp</h3>
          <p className="text-sm text-stone-500 mt-1">
            Thử đổi từ khóa tìm kiếm hoặc đặt lại bộ lọc để xem toàn bộ thực đơn.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-4 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              Xem tất cả món
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {products.map((product) => {
            const available = Boolean(product.isAvailable);
            const prodSummary = ratingSummaries[product.id] ?? {
              averageScore: 0,
              totalRatings: 0,
            };

            return (
              <div
                key={product.id}
                onClick={() => openProductModal(product)}
                className={`group bg-white rounded-2xl border border-stone-200/90 overflow-hidden shadow-2xs hover:shadow-lg transition-all flex flex-col cursor-pointer ${
                  available ? 'hover:border-amber-300' : 'opacity-75'
                }`}
              >
                {/* Ảnh sản phẩm */}
                <div className="relative h-52 bg-stone-100 overflow-hidden">
                  <SafeImage
                    src={product.imageUrl}
                    alt={product.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />

                  <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent pointer-events-none" />

                  <span
                    className={`absolute top-3 right-3 px-2.5 py-1 rounded-full text-[11px] font-bold shadow-2xs ${
                      available
                        ? 'bg-emerald-600/95 text-white'
                        : 'bg-stone-900/85 text-stone-200'
                    }`}
                  >
                    {available ? 'Còn hàng' : 'Tạm hết'}
                  </span>
                </div>

                {/* Nội dung thẻ */}
                <div className="p-4 flex-1 flex flex-col">
                  {product.categoryName && (
                    <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 mb-1">
                      {product.categoryName}
                    </span>
                  )}

                  <h3 className="text-base font-bold text-stone-800 group-hover:text-amber-800 transition-colors line-clamp-1">
                    {product.name}
                  </h3>

                  {/* Số sao trung bình & tổng lượt đánh giá trên component sản phẩm */}
                  <div className="mt-1.5 flex items-center gap-1.5">
                    {prodSummary.totalRatings > 0 ? (
                      <>
                        <StarRow value={prodSummary.averageScore} />
                        <span className="text-xs font-bold text-amber-800">
                          {prodSummary.averageScore.toFixed(1)}
                        </span>
                        <span className="text-[11px] text-stone-500">
                          ({prodSummary.totalRatings})
                        </span>
                      </>
                    ) : (
                      <span className="text-[11px] text-stone-400">Chưa có đánh giá</span>
                    )}
                  </div>

                  <p className="text-xs text-stone-500 mt-1.5 line-clamp-2 flex-1 leading-relaxed">
                    {product.description || 'Thức uống pha chế tươi mới mỗi ngày tại CoffeeHouse.'}
                  </p>

                  <div className="mt-4 pt-3 border-t border-stone-100 flex items-center justify-between gap-2">
                    <span className="text-base font-extrabold text-amber-800">
                      {formatPrice(product.basePrice)}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAskAi(
                            `Tư vấn giúp mình về món "${product.name}" (${formatPrice(
                              product.basePrice
                            )}) của quán nhé!`
                          );
                        }}
                        title="Hỏi AI về món này"
                        className="p-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/70 transition-colors cursor-pointer"
                      >
                        <MessageSquare className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        disabled={!available}
                        onClick={(e) => {
                          e.stopPropagation();
                          addToCart(product, 1, '');
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:bg-stone-300 text-white text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed shadow-2xs"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Chọn</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 5. Phân trang */}
      {pageInfo.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <p className="text-xs text-stone-500">
            Trang <span className="font-semibold text-stone-800">{page + 1}</span> /{' '}
            <span className="font-semibold text-stone-800">{pageInfo.totalPages}</span> (tổng{' '}
            {pageInfo.totalElements} món)
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pageInfo.first}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Trước</span>
            </button>

            <button
              type="button"
              disabled={pageInfo.last}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
            >
              <span>Sau</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Thanh nổi tóm tắt dưới đáy khi có món trong khay */}
      {totalCartCount > 0 && !isCartOpen && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-2rem)] max-w-xl bg-stone-950/95 backdrop-blur-md text-white rounded-2xl shadow-2xl border border-stone-700/90 px-4 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-stone-950 flex items-center justify-center font-extrabold text-sm shrink-0">
              {totalCartCount}
            </div>
            <div>
              <p className="text-xs text-stone-400">Tạm tính khay chọn món</p>
              <p className="text-base font-extrabold text-amber-300">
                {formatPrice(totalCartAmount)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-sm font-bold transition-colors cursor-pointer"
          >
            Xem khay món
          </button>
        </div>
      )}

      {/* Modal chi tiết sản phẩm cỡ lớn (2 cột: thông tin món + đặt món & đánh giá) */}
      {selectedProduct && (
        <div
          onClick={() => setSelectedProduct(null)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative bg-white rounded-3xl max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-stone-200"
          >
            <button
              type="button"
              onClick={() => setSelectedProduct(null)}
              className="absolute top-4 right-4 z-10 p-2 rounded-full bg-stone-900/70 text-white hover:bg-stone-900 transition-colors cursor-pointer"
              aria-label="Đóng"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="grid grid-cols-1 lg:grid-cols-12">
              {/* Cột trái: Ảnh lớn & thông tin chi tiết món */}
              <div className="lg:col-span-5 bg-stone-50/70 border-b lg:border-b-0 lg:border-r border-stone-200 flex flex-col">
                <div className="relative h-64 sm:h-72 lg:h-80 bg-stone-100 shrink-0">
                  <SafeImage
                    src={selectedProduct.imageUrl}
                    alt={selectedProduct.name}
                    className="w-full h-full object-cover"
                    iconClassName="w-20 h-20"
                  />
                  <span
                    className={`absolute top-4 left-4 px-3 py-1 rounded-full text-xs font-bold shadow-xs ${
                      selectedProduct.isAvailable
                        ? 'bg-emerald-600 text-white'
                        : 'bg-stone-900/85 text-stone-200'
                    }`}
                  >
                    {selectedProduct.isAvailable ? 'Đang phục vụ' : 'Tạm hết hàng'}
                  </span>
                </div>

                <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    {selectedProduct.categoryName && (
                      <span className="inline-block text-xs font-bold uppercase tracking-wider text-amber-700 bg-amber-100/70 px-2.5 py-0.5 rounded-lg">
                        {selectedProduct.categoryName}
                      </span>
                    )}
                    <h3 className="text-2xl font-extrabold text-stone-900 leading-snug">
                      {selectedProduct.name}
                    </h3>
                    <p className="text-2xl font-extrabold text-amber-800">
                      {formatPrice(selectedProduct.basePrice)}
                    </p>
                    <p className="text-sm text-stone-600 leading-relaxed pt-1">
                      {selectedProduct.description ||
                        'Thức uống được pha chế từ nguyên liệu chọn lọc mỗi ngày tại CoffeeHouse.'}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      handleAskAi(
                        `Tư vấn giúp mình về món "${selectedProduct.name}" (${formatPrice(
                          selectedProduct.basePrice
                        )}) của quán nhé!`
                      )
                    }
                    className="w-full py-2.5 px-4 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-amber-700" />
                    <span>Nhờ AI Barista tư vấn món này</span>
                  </button>
                </div>
              </div>

              {/* Cột phải: Tùy chỉnh đặt món & Khu vực đánh giá */}
              <div className="lg:col-span-7 p-6 sm:p-7 space-y-5">
                <div className="space-y-2.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-stone-500">
                    Ghi chú pha chế (tùy chọn)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_NOTES.map((noteItem) => {
                      const active = modalNote.includes(noteItem);
                      return (
                        <button
                          key={noteItem}
                          type="button"
                          onClick={() =>
                            setModalNote((prev) =>
                              prev.includes(noteItem)
                                ? prev
                                    .split(', ')
                                    .filter((n) => n !== noteItem)
                                    .join(', ')
                                : prev
                                ? `${prev}, ${noteItem}`
                                : noteItem
                            )
                          }
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-amber-50 border-amber-400 text-amber-900'
                              : 'bg-stone-50 border-stone-200 text-stone-600 hover:border-stone-300'
                          }`}
                        >
                          {noteItem}
                        </button>
                      );
                    })}
                  </div>

                  <input
                    type="text"
                    value={modalNote}
                    onChange={(e) => setModalNote(e.target.value)}
                    placeholder="Nhập thêm yêu cầu riêng (ví dụ: 50% đường, mang về...)"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600 focus:border-transparent"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="inline-flex items-center rounded-xl border border-stone-300 bg-stone-50">
                    <button
                      type="button"
                      onClick={() => setModalQty((q) => Math.max(1, q - 1))}
                      className="p-3 text-stone-600 hover:text-stone-900 cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="px-4 text-sm font-extrabold text-stone-800">
                      {modalQty}
                    </span>
                    <button
                      type="button"
                      onClick={() => setModalQty((q) => q + 1)}
                      className="p-3 text-stone-600 hover:text-stone-900 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={!selectedProduct.isAvailable}
                    onClick={() => {
                      addToCart(selectedProduct, modalQty, modalNote);
                      setSelectedProduct(null);
                    }}
                    className="flex-1 py-3 px-5 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:bg-stone-300 text-white text-sm font-bold transition-colors cursor-pointer disabled:cursor-not-allowed shadow-sm"
                  >
                    {selectedProduct.isAvailable
                      ? `Thêm vào khay • ${formatPrice(
                          (Number(selectedProduct.basePrice) || 0) * modalQty
                        )}`
                      : 'Món tạm hết hàng'}
                  </button>
                </div>

                <ProductRatingBlock
                  productId={selectedProduct.id}
                  currentAccountId={currentAccountId}
                  isAuthenticated={isAuthenticated}
                  onRatingChange={handleProductRatingSummaryChange}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Drawer Khay chọn món */}
      {isCartOpen && (
        <div
          onClick={() => setIsCartOpen(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex justify-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col"
          >
            <div className="p-5 border-b border-stone-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-800 flex items-center justify-center border border-amber-200/70">
                  <ShoppingBag className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-stone-800">Khay chọn món</h2>
                  <p className="text-xs text-stone-500">{totalCartCount} món đang chọn</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsCartOpen(false)}
                className="p-2 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {cartItems.length === 0 ? (
                <div className="py-16 text-center space-y-2">
                  <Coffee className="w-12 h-12 text-stone-300 mx-auto" />
                  <p className="text-sm font-semibold text-stone-700">Khay chọn món đang trống</p>
                  <p className="text-xs text-stone-500">
                    Bấm nút <strong>Chọn</strong> trên từng đồ uống để thêm vào danh sách dự kiến.
                  </p>
                </div>
              ) : (
                cartItems.map((item) => (
                  <div
                    key={item.key}
                    className="p-3.5 rounded-2xl border border-stone-200/90 bg-stone-50/70 flex items-start gap-3"
                  >
                    <div className="w-14 h-14 rounded-xl overflow-hidden bg-stone-100 shrink-0 border border-stone-200">
                      <SafeImage
                        src={item.imageUrl}
                        alt={item.name}
                        className="w-full h-full object-cover"
                        iconClassName="w-6 h-6"
                      />
                    </div>

                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-bold text-stone-800 truncate">{item.name}</h4>
                      {item.note && (
                        <p className="text-xs text-amber-800 mt-0.5 line-clamp-1">
                          Ghi chú: {item.note}
                        </p>
                      )}
                      <p className="text-xs font-bold text-stone-700 mt-1">
                        {formatPrice(item.basePrice * item.quantity)}
                      </p>

                      <div className="mt-2 flex items-center justify-between">
                        <div className="inline-flex items-center rounded-lg border border-stone-300 bg-white">
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(item.key, -1)}
                            className="p-1.5 text-stone-600 hover:text-stone-900 cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="px-2.5 text-xs font-bold text-stone-800">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(item.key, 1)}
                            className="p-1.5 text-stone-600 hover:text-stone-900 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeCartItem(item.key)}
                          title="Xóa món"
                          className="p-1.5 text-stone-400 hover:text-red-600 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {cartItems.length > 0 && (
              <div className="p-5 border-t border-stone-200 bg-stone-50 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-stone-600">Tạm tính ({totalCartCount} món)</span>
                  <span className="text-lg font-extrabold text-amber-800">
                    {formatPrice(totalCartAmount)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIsCartOpen(false);
                      navigate(isAuthenticated ? '/reservations' : '/login', {
                        state: { preselectedItems: cartItems, redirectTo: '/reservations' },
                      });
                    }}
                    className="py-2.5 px-3 rounded-xl border border-amber-700 text-amber-800 hover:bg-amber-50 text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CalendarCheck className="w-4 h-4" />
                    <span>Đặt bàn</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsCartOpen(false);
                      navigate(isAuthenticated ? '/checkout' : '/login', {
                        state: { preselectedItems: cartItems, redirectTo: '/checkout' },
                      });
                    }}
                    className="py-2.5 px-3 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>Đặt giao hàng</span>
                  </button>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={handleAskAiAboutCart}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 hover:text-amber-900 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Nhờ AI tư vấn khay món</span>
                  </button>

                  <button
                    type="button"
                    onClick={clearCart}
                    className="text-xs font-medium text-stone-500 hover:text-red-600 transition-colors cursor-pointer"
                  >
                    Xóa khay món
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default MenuPage;