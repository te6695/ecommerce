import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import api from "../../api/axios";
import { Package, FolderOpen, AlertTriangle } from "lucide-react";

export default function StoreHome() {
  const { user } = useAuth();
  
  const [stats, setStats] = useState({
    products: 0,
    categories: 0,
    lowStock: 0,
  });

  useEffect(() => {
    api.get("/store/products/", { params: { page_size: 1 } })
      .then(({ data }) => setStats((s) => ({ ...s, products: data.count })))
      .catch(() => {});

    api.get("/store/categories/")
      .then(({ data }) => setStats((s) => ({ ...s, categories: data.length })))
      .catch(() => {});
  }, []);

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">
          Welcome, {user?.full_name || user?.email}
        </h1>
        <p className="text-gray-500 text-sm">Store manager dashboard</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-8">
        <Stat label="Products" value={stats.products} icon={Package} />
        <Stat label="Categories" value={stats.categories} icon={FolderOpen} />
        <Stat label="Low stock" value={stats.lowStock} icon={AlertTriangle} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {/* Placeholder for future tiles */}
      </div>
    </div>
  );
}

function Stat({ 
  label, 
  value, 
  icon: IconComponent 
}: { 
  label: string; 
  value: number; 
  icon: React.ComponentType<{ className?: string }> 
}) {
  return (
    <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg p-3 shadow-sm">
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">{label}</span>
        <IconComponent className="w-4 h-4 text-gray-400" />
      </div>
      <div className="text-xl font-bold text-gray-900 dark:text-gray-100">{value}</div>
    </div>
  );
}