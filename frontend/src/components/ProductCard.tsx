import { useState } from "react";
import type { Product } from "../pages/customer/HomePage";
import { useCart } from "../hooks/useCart";
import { useAuth } from "../context/AuthContext";
import api from "../api/axios";
import { ImageOff, Star, Check, Loader2 } from "lucide-react";

export default function ProductCard({
  product,
  onClick,
}: {
  product: Product;
  onClick: () => void;
}) {
  const { add } = useCart();
  const { user } = useAuth();
  const [added, setAdded] = useState(false);
  const [loading, setLoading] = useState(false);

  const onAdd = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (added || loading) return;
    setLoading(true);

    try {
      if (user) {
        // ---------- LOGGED IN: hit the backend directly ----------
        // Assumes your API supports this endpoint. If not, use the merge approach
        // but ONLY for a single product right after login.
        await api.post("/store/cart/add/", {
          product: product.id,
          quantity: 1,
        });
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
          1
        );
      }

      setAdded(true);
      setTimeout(() => setAdded(false), 1200);
    } catch (err) {
      console.error("Add to cart failed", err);
    } finally {
      setLoading(false);
    }
  };

  const rating = product.average_rating;

  return (
    <div
      onClick={onClick}
      className="group cursor-pointer rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden hover:shadow-lg transition"
    >
      <div className="aspect-square bg-gray-100 dark:bg-gray-800 overflow-hidden relative">
        {product.primary_image ? (
          <img
            src={product.primary_image}
            alt={product.name}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-gray-400">
            <ImageOff className="w-10 h-10" />
          </div>
        )}
      </div>

      <div className="p-4">
        <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">
          {product.category || "Uncategorized"}
        </p>
        <h3 className="font-medium text-sm line-clamp-2 mb-2">{product.name}</h3>

        <div className="flex items-center gap-1 mb-3">
          <Stars value={rating.average} />
          <span className="text-xs text-gray-500">({rating.count})</span>
        </div>

        <div className="flex items-center justify-between">
          <div>
            {product.discount_price ? (
              <>
                <span className="font-bold text-blue-600">
                  {product.current_price} ETB
                </span>
                <span className="text-xs line-through text-gray-400 ml-2">
                  {product.price}
                </span>
              </>
            ) : (
              <span className="font-bold text-blue-600">
                {product.current_price} ETB
              </span>
            )}
          </div>

          <button
            onClick={onAdd}
            disabled={product.stock === 0 || added || loading}
            className={
              "text-xs px-3 py-1.5 rounded-lg font-medium transition flex items-center gap-1 " +
              (product.stock === 0
                ? "bg-gray-200 dark:bg-gray-700 text-gray-400 cursor-not-allowed"
                : added
                ? "bg-green-600 text-white"
                : "bg-blue-600 text-white hover:bg-blue-700")
            }
          >
            {product.stock === 0 ? (
              "Out"
            ) : added ? (
              <>
                <Check className="w-3 h-3" /> Added
              </>
            ) : loading ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              "Add"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

function Stars({ value }: { value: number }) {
  const roundedValue = Math.round(value);
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`w-3.5 h-3.5 ${
            n <= roundedValue
              ? "text-amber-400 fill-amber-400"
              : "text-gray-300 dark:text-gray-700"
          }`}
        />
      ))}
    </div>
  );
}