import { useEffect } from "react";
import { useAuth } from "../../context/AuthContext";
import { useNavigate, Link } from "react-router-dom";
import { Sparkles, ImageOff } from "lucide-react";

type Product = {
  id: string;
  name: string;
  slug: string;
  primary_image: string | null;
  current_price: string;
  average_rating: { average: number; count: number };
};

const PLACEHOLDER_RECOMMENDATIONS: Product[] = [
  {
    id: "placeholder-1",
    name: "Coming soon",
    slug: "#",
    primary_image: null,
    current_price: "—",
    average_rating: { average: 0, count: 0 },
  },
  {
    id: "placeholder-2",
    name: "Coming soon",
    slug: "#",
    primary_image: null,
    current_price: "—",
    average_rating: { average: 0, count: 0 },
  },
  {
    id: "placeholder-3",
    name: "Coming soon",
    slug: "#",
    primary_image: null,
    current_price: "—",
    average_rating: { average: 0, count: 0 },
  },
  {
    id: "placeholder-4",
    name: "Coming soon",
    slug: "#",
    primary_image: null,
    current_price: "—",
    average_rating: { average: 0, count: 0 },
  },
];

export default function CustomerDashboard() {
  const { user, isProfileReady } = useAuth();
  const navigate = useNavigate();

  // Defensive redirect — the router guard already does this,
  // but this protects against direct usage / future refactors.
  useEffect(() => {
    if (user && user.role === "customer" && !isProfileReady) {
      navigate("/complete-profile", { replace: true });
    }
  }, [user, isProfileReady, navigate]);

  return (
    <div className="w-full">
      <div className="mb-6">
        <h1 className="text-2xl md:text-3xl font-bold mb-1">
          Welcome back, {user?.full_name?.split(" ")[0] || "Customer"}!
        </h1>
        <p className="text-gray-500 text-sm">
          Here are some picks we think you'll love.
        </p>
      </div>

      <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
        <Sparkles className="w-5 h-5 text-amber-500" /> Recommended for you
      </h2>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
        {PLACEHOLDER_RECOMMENDATIONS.map((p) => (
          <div
            key={p.id}
            className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg overflow-hidden opacity-60"
          >
            <div className="aspect-square bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-gray-400">
              <ImageOff className="w-8 h-8" />
            </div>
            <div className="p-3">
              <p className="text-sm font-medium text-gray-500">{p.name}</p>
              <p className="text-xs text-gray-400 mt-1">
                AI recommendations will appear here
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}