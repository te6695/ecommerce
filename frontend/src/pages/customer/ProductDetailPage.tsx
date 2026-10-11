import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import api from "../../api/axios";
import { useCart } from "../../hooks/useCart";
import { useAuth } from "../../context/AuthContext";
import { ImageOff, Loader2 } from "lucide-react";

type Review = {
  id: string;
  rating: number;
  comment: string;
  created_at: string;
  user_email: string;
  user_name: string;
};

type ProductDetail = {
  id: string;
  name: string;
  slug: string;
  description: string;
  price: string;
  discount_price: string | null;
  current_price: string;
  brand: string;
  category: string | null;
  images: { id: string; image: string; alt_text: string; is_primary: boolean }[];
  primary_image: string | null;
  average_rating: { average: number; count: number };
  stock: number;
  reviews?: Review[];
};

export default function ProductDetailPage() {
  const { slug = "" } = useParams();
  const navigate = useNavigate();
  const { add } = useCart();
  const { user } = useAuth();

  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [myRating, setMyRating] = useState(5);
  const [myComment, setMyComment] = useState("");
  const [reviewErr, setReviewErr] = useState("");

  const load = () => {
    setLoading(true);
    api
      .get(`/store/products/${slug}/`)
      .then(({ data }) => {
        setProduct(data);
        setReviews(data.reviews || []);
      })
      .finally(() => setLoading(false));
  };

  useEffect(load, [slug]);

  if (loading) return <p className="p-8">Loading…</p>;
  if (!product) return <p className="p-8">Product not found.</p>;

  const onAdd = async () => {
    if (adding) return;
    setAdding(true);

    try {
      if (user) {
        // ---------- LOGGED IN: hit Django directly ----------
        await api.post("/store/cart/add/", {
          product: product.id,
          quantity: Math.max(1, qty),
        });
        // Tell the sidebar to refresh its count
        window.dispatchEvent(new Event("cart-updated"));
      } else {
        // ---------- GUEST: use localStorage ----------
        add(
          {
            productId: product.id,
            slug: product.slug,
            name: product.name,
            price: Number(product.current_price),
            image: product.primary_image,
          },
          Math.max(1, qty)
        );
      }
      navigate("/cart");
    } catch (err) {
      console.error("Add to cart failed", err);
    } finally {
      setAdding(false);
    }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewErr("");
    try {
      await api.post(`/store/products/${slug}/reviews/`, {
        rating: myRating,
        comment: myComment,
      });
      setMyComment("");
      load();
    } catch (e: any) {
      setReviewErr(e.response?.data?.error || "Could not submit review.");
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <button
        onClick={() => navigate(-1)}
        className="text-sm text-gray-500 hover:text-blue-600 mb-6"
      >
        ← Back
      </button>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {/* Images */}
        <div>
          <div className="aspect-square rounded-xl overflow-hidden bg-gray-100 dark:bg-gray-800">
            {product.primary_image ? (
              <img
                src={product.primary_image}
                alt={product.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-gray-400">
                <ImageOff className="w-16 h-16" />
              </div>
            )}
          </div>
          {product.images.length > 1 && (
            <div className="grid grid-cols-5 gap-2 mt-3">
              {product.images.map((img) => (
                <div
                  key={img.id}
                  className="aspect-square rounded-lg overflow-hidden border"
                >
                  <img
                    src={img.image}
                    alt={img.alt_text}
                    className="w-full h-full object-cover"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Info */}
        <div>
          <p className="text-xs uppercase text-gray-500 mb-1">
            {product.category}
          </p>
          <h1 className="text-2xl font-bold mb-2">{product.name}</h1>

          <div className="flex items-center gap-2 mb-4">
            <Stars value={product.average_rating.average} />
            <span className="text-sm text-gray-500">
              {product.average_rating.average} ({product.average_rating.count}{" "}
              reviews)
            </span>
          </div>

          <div className="text-3xl font-bold text-blue-600 mb-4">
            {product.current_price} ETB
            {product.discount_price && (
              <span className="text-base line-through text-gray-400 ml-3">
                {product.price}
              </span>
            )}
          </div>

          <p className="text-sm text-gray-600 dark:text-gray-400 mb-6">
            {product.description || "No description provided."}
          </p>

          <div className="mb-6">
            <span className="text-sm text-gray-500">
              {product.stock > 0 ? `In stock: ${product.stock}` : "Out of stock"}
            </span>
          </div>

          <div className="flex items-center gap-3 mb-6">
            <div className="flex items-center border rounded-lg">
              <button
                onClick={() => setQty(Math.max(1, qty - 1))}
                className="px-3 py-2 text-lg"
              >
                −
              </button>
              <span className="px-4">{qty}</span>
              <button
                onClick={() => setQty(qty + 1)}
                className="px-3 py-2 text-lg"
              >
                +
              </button>
            </div>

            <button
              onClick={onAdd}
              disabled={product.stock === 0 || adding}
              className="flex-1 bg-blue-600 text-white py-3 rounded-lg font-medium hover:bg-blue-700 disabled:bg-gray-400 flex items-center justify-center gap-2"
            >
              {adding ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Adding…
                </>
              ) : (
                "Add to cart"
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Reviews */}
      <section className="mt-12">
        <h2 className="text-xl font-semibold mb-4">
          Reviews ({reviews.length})
        </h2>

        {user && (
          <form
            onSubmit={submitReview}
            className="border rounded-lg p-4 mb-6 space-y-3 bg-white dark:bg-gray-900"
          >
            {reviewErr && <p className="text-red-600 text-sm">{reviewErr}</p>}
            <div className="flex items-center gap-2">
              <span className="text-sm">Your rating:</span>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setMyRating(n)}
                  className={
                    "text-2xl " +
                    (n <= myRating ? "text-yellow-500" : "text-gray-300")
                  }
                >
                  ★
                </button>
              ))}
            </div>
            <textarea
              value={myComment}
              onChange={(e) => setMyComment(e.target.value)}
              placeholder="Write a review…"
              rows={3}
              className="w-full border rounded px-3 py-2 dark:bg-gray-800 dark:border-gray-700"
            />
            <button className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-blue-700">
              Submit review
            </button>
          </form>
        )}

        {reviews.length === 0 ? (
          <p className="text-gray-500 text-sm">No reviews yet.</p>
        ) : (
          <div className="space-y-3">
            {reviews.map((r) => (
              <div
                key={r.id}
                className="border rounded-lg p-4 bg-white dark:bg-gray-900"
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-medium text-sm">
                    {r.user_name || r.user_email}
                  </span>
                  <Stars value={r.rating} />
                </div>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  {r.comment}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Stars({ value }: { value: number }) {
  return (
    <div className="flex text-yellow-500">
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={n <= Math.round(value) ? "" : "opacity-30"}>
          ★
        </span>
      ))}
    </div>
  );
}