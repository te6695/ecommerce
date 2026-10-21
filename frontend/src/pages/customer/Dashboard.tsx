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
  const [error, setError] = useState("");

  // Redirect if profile incomplete
  useEffect(() => {
    if (user && user.role === "customer" && !isProfileReady) {
      navigate("/complete-profile", { replace: true });
    }
  }, [user, isProfileReady, navigate]);

  const fetchRecommendations = () => {
    setLoading(true);
    setError("");
    
    api
      .get("/store/recommendations/")
      .then(({ data }) => {
        // Log the raw data so we can see exactly what Django sends
        console.log("Raw recommendations data:", data);
        let list = [];
        if (Array.isArray(data)) {
          list = data;
        } else if (data && Array.isArray(data.recommendations)) {
          list = data.recommendations;
        }

        setProducts(list);
      })
      .catch((e: any) => {
        console.error("Recommendations failed:", e.response?.data);
        setError(e.response?.data?.error || "Could not load recommendations.");
        setProducts([]);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchRecommendations();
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

      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-amber-500" /> Recommended for you
        </h2>
        
      </div>

      {error && (
        <p className="text-red-600 text-sm bg-red-50 p-2 rounded mb-4">
          {error}
        </p>
      )}

      {loading ? (
        <p className="text-gray-500">Loading recommendations…</p>
      ) : products.length === 0 ? (
        <div className="text-center py-12 bg-gray-50 dark:bg-gray-900 rounded-lg border border-dashed border-gray-300 dark:border-gray-700">
          <p className="text-gray-500 font-medium mb-2">No recommendations yet</p>
          <p className="text-sm text-gray-400">
            Try buying a product or browsing our catalog to train the AI!
          </p>
          <Link
            to="/"
            className="inline-block mt-4 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
          >
            Browse Products
          </Link>
        </div>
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