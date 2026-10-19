import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Sparkles, ImageOff } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import api from "../../api/axios";

type Product = {
  id: string;
  name: string;
  slug: string;
  primary_image: string | null;
  current_price: string;
  average_rating: { average: number; count: number };
};

export default function CustomerDashboard() {
  const { user, isProfileReady } = useAuth();
  const navigate = useNavigate();

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  // Redirect if profile incomplete
  useEffect(() => {
    if (user && user.role === "customer" && !isProfileReady) {
      navigate("/complete-profile", { replace: true });
    }
  }, [user, isProfileReady, navigate]);

  // Fetch AI recommendations
  useEffect(() => {
    api
      .get("/store/recommendations/")
      .then(({ data }) => setProducts(data))
      .catch((e: any) => {
        console.error("Recommendations failed:", e.response?.data);
        setProducts([]);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="w-full">
      <div className="mb-6">
        <h5 className="text-2xl md:text-3xl font-bold mb-1">
          Welcome back, {user?.full_name?.split(" ")[0] || "Customer"}!
        </h5>
        <p className="text-gray-500 text-sm">
          Here are some picks we think you'll love.
        </p>
      </div>

      <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
        <Sparkles className="w-5 h-5 text-amber-500" /> Recommended for you
      </h2>

      {loading ? (
        <p className="text-gray-500">Loading recommendations…</p>
      ) : products.length === 0 ? (
        <p className="text-gray-500">
          No recommendations yet — start browsing products!
        </p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
          {products.map((p) => (
            <Link
              key={p.id}
              to={`/product/${p.slug}`}
              className="group bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg overflow-hidden hover:shadow-md transition"
            >
              <div className="aspect-square bg-gray-100 dark:bg-gray-800">
                {p.primary_image ? (
                  <img
                    src={p.primary_image}
                    alt={p.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-400">
                    <ImageOff className="w-8 h-8" />
                  </div>
                )}
              </div>
              <div className="p-3">
                <p className="text-sm font-medium line-clamp-2">{p.name}</p>
                <p className="text-blue-600 font-semibold text-sm mt-1">
                  {p.current_price} ETB
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}