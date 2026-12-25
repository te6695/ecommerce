import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import {
  AlertTriangle,
  BrainCircuit,
  CalendarDays,
  ExternalLink,
  Package,
  PackageX,
  RefreshCw,
  Search,
  TrendingDown,
  Warehouse,
} from "lucide-react";

import api from "../../api/axios";

// --------------------------------------------------
// TYPES
// --------------------------------------------------

interface InventoryItem {
  id: string;
  product_id: string;
  product_name: string;
  stock: number;
  reorder_level: number;
  sku?: string;
  variant_id?: string | null;
  color?: string;
  size?: string;
}

interface ForecastDay {
  date: string;
  predicted_demand: number;
}

interface DemandForecast {
  product_id: string;
  product_name: string;
  method: string;
  historical_days: number;
  total_historical_units: number;
  average_daily_demand: number;
  forecast_start_date: string;
  forecast_end_date: string;
  forecast: ForecastDay[];
  total_predicted_demand: number;
  message?: string;
}

interface EvaluationMetrics {
  mae: number | null;
  rmse: number | null;
  mape: number | null;
  wape: number | null;
  smape: number | null;
  forecast_bias: number | null;
  bias_percentage: number | null;
}

interface ProductEvaluation {
  product_id: string;
  product_name: string;
  success: boolean;
  message?: string;
  historical_days?: number;
  evaluated_days?: number;
  evaluation_windows?: number;
  metrics?: EvaluationMetrics;
  method_counts?: {
    random_forest: number;
    moving_average: number;
  };
}

interface EvaluationResponse {
  success: boolean;
  evaluation_method?: string;
  forecast_horizon?: number;
  count: number;
  evaluated_products: number;
  insufficient_data_products: number;
  macro_average_metrics: EvaluationMetrics;
  products: ProductEvaluation[];
}

interface InventoryRecommendation {
  product_id: string;
  product_name: string;
  stock: number;
  reorder_level: number;
  predicted_demand: number;
  safety_stock: number;
  recommended_quantity: number;
  average_daily_demand: number;
  status: string;
}

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

const AI_ENGINE_URL = (
  import.meta.env.VITE_AI_ENGINE_URL || "http://127.0.0.1:8001"
).replace(/\/+$/, "");

const aiClient = axios.create({
  baseURL: AI_ENGINE_URL,
  timeout: 30000,
});

// --------------------------------------------------
// HELPERS (pure, module-level)
// --------------------------------------------------

const getArray = (data: any): any[] => {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(data?.inventory)) return data.inventory;
  if (Array.isArray(data?.items)) return data.items;
  return [];
};

const numberValue = (value: any): number => {
  const result = Number(value);
  return Number.isFinite(result) ? Math.max(0, result) : 0;
};

const formatMetric = (
  value: number | null | undefined,
  suffix = ""
): string => {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "N/A";
  }
  return `${value.toFixed(2)}${suffix}`;
};

const normalizeInventory = (data: any): InventoryItem[] => {
  return getArray(data).map((item: any) => {
    const product = item.product || {};

    const productId = String(
      item.product_id ||
        product.id ||
        (typeof item.product === "string" ? item.product : "") ||
        ""
    );

    return {
      id: String(item.id || item.pk || item.item_key || productId),
      product_id: productId,
      product_name:
        item.product_name || product.name || item.name || "Unknown product",
      stock: numberValue(item.stock ?? item.quantity ?? item.current_stock),
      reorder_level: numberValue(
        item.reorder_level ?? item.minimum_stock ?? 5
      ),
      sku: item.sku || product.sku || "",
      variant_id: item.variant_id || null,
      color: item.color || "",
      size: item.size || "",
    };
  });
};

const normalizeForecasts = (data: any): DemandForecast[] => {
  const forecasts = Array.isArray(data)
    ? data
    : data?.forecasts || data?.results || [];

  if (!Array.isArray(forecasts)) return [];

  return forecasts.map((item: any) => {
    const forecast = Array.isArray(item.forecast) ? item.forecast : [];

    return {
      product_id: String(item.product_id || ""),
      product_name: item.product_name || "Unknown product",
      method: item.method || "unknown",
      historical_days: numberValue(item.historical_days),
      total_historical_units: numberValue(item.total_historical_units),
      average_daily_demand: numberValue(item.average_daily_demand),
      forecast_start_date: item.forecast_start_date || "",
      forecast_end_date: item.forecast_end_date || "",
      total_predicted_demand: numberValue(item.total_predicted_demand),
      message: item.message || "",
      forecast: forecast.map((day: any) => ({
        date: day.date || "",
        predicted_demand: numberValue(
          day.predicted_demand ??
            day.predicted_units ??
            day.predicted_quantity ??
            day.demand ??
            day.forecast
        ),
      })),
    };
  });
};

// --------------------------------------------------
// STATUS BADGE
// --------------------------------------------------

const STATUS_STYLES: Record<string, string> = {
  healthy:
    "bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-400",
  low_stock:
    "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",
  out_of_stock:
    "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400",
  stockout_risk:
    "bg-orange-100 text-orange-700 dark:bg-orange-950/40 dark:text-orange-400",
};

const STATUS_LABELS: Record<string, string> = {
  healthy: "Healthy",
  low_stock: "Low stock",
  out_of_stock: "Out of stock",
  stockout_risk: "Stockout risk",
};

function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${
        STATUS_STYLES[status] || STATUS_STYLES.healthy
      }`}
    >
      {STATUS_LABELS[status] || status}
    </span>
  );
}

// --------------------------------------------------
// COMPONENT
// --------------------------------------------------

export default function AIInventoryManagement() {
  const navigate = useNavigate();

  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [forecasts, setForecasts] = useState<DemandForecast[]>([]);
  const [evaluation, setEvaluation] = useState<EvaluationResponse | null>(
    null
  );

  const [evaluationError, setEvaluationError] = useState("");
  const [horizon, setHorizon] = useState(7);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [inventoryError, setInventoryError] = useState("");
  const [forecastError, setForecastError] = useState("");
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  // ------------------------------------------------
  // FETCH DATA
  // ------------------------------------------------

  const loadData = useCallback(
    async (manual = false) => {
      if (manual) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setInventoryError("");
      setForecastError("");
      setEvaluationError("");

      const [inventoryResult, forecastResult, evaluationResult] =
        await Promise.allSettled([
          api.get("/store/inventory/"),
          aiClient.get("/api/v1/forecast/demand", { params: { horizon } }),
          aiClient.get("/api/v1/forecast/evaluation", {
            params: { horizon },
          }),
        ]);

      let anySuccess = false;

      // INVENTORY
      if (inventoryResult.status === "fulfilled") {
        setInventory(normalizeInventory(inventoryResult.value.data));
        anySuccess = true;
      } else {
        setInventoryError(
          inventoryResult.reason?.response?.data?.detail ||
            inventoryResult.reason?.response?.data?.error ||
            inventoryResult.reason?.message ||
            "Unable to load inventory."
        );
      }

      // FORECAST
      if (forecastResult.status === "fulfilled") {
        setForecasts(normalizeForecasts(forecastResult.value.data));
        anySuccess = true;
      } else {
        setForecasts([]);
        setForecastError(
          forecastResult.reason?.response?.data?.detail ||
            forecastResult.reason?.message ||
            "Unable to connect to the AI forecasting service."
        );
      }

      // EVALUATION
      if (evaluationResult.status === "fulfilled") {
        setEvaluation(evaluationResult.value.data);
        anySuccess = true;
      } else {
        setEvaluation(null);
        setEvaluationError(
          evaluationResult.reason?.response?.data?.detail ||
            evaluationResult.reason?.message ||
            "Unable to load forecasting evaluation."
        );
      }

      if (anySuccess) {
        setLastUpdated(new Date());
      }

      setLoading(false);
      setRefreshing(false);
    },
    [horizon]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  // ------------------------------------------------
  // NAVIGATION TO PRODUCT MANAGEMENT
  // ------------------------------------------------

  const openProductManagement = (productId: string, applyStock?: number) => {
  const query = new URLSearchParams();
  query.set("edit", productId);
  if (applyStock && applyStock > 0) {
    query.set("applyStock", String(applyStock));
  }
  navigate(`/staff/products?${query.toString()}`);
};

  // ------------------------------------------------
  // AGGREGATE INVENTORY BY PRODUCT
  // ------------------------------------------------

  const productInventory = useMemo(() => {
    const grouped = new Map<
      string,
      {
        product_id: string;
        product_name: string;
        stock: number;
        reorder_level: number;
      }
    >();

    inventory.forEach((item) => {
      const key = item.product_id || item.id;
      if (!key) return;

      const existing = grouped.get(key);

      if (existing) {
        existing.stock += item.stock;
        existing.reorder_level = Math.max(
          existing.reorder_level,
          item.reorder_level
        );
      } else {
        grouped.set(key, {
          product_id: key,
          product_name: item.product_name,
          stock: item.stock,
          reorder_level: item.reorder_level,
        });
      }
    });

    return Array.from(grouped.values());
  }, [inventory]);

  // ------------------------------------------------
  // RECOMMENDATIONS
  // ------------------------------------------------

  const recommendations = useMemo<InventoryRecommendation[]>(() => {
    const forecastMap = new Map(
      forecasts.map((item) => [item.product_id, item])
    );

    return productInventory.map((item) => {
      const forecast = forecastMap.get(item.product_id);

      const predictedDemand = numberValue(forecast?.total_predicted_demand);
      const averageDailyDemand = numberValue(
        forecast?.average_daily_demand
      );

      const safetyStock = Math.ceil(averageDailyDemand * 3);

      const recommendedQuantity = Math.max(
        0,
        Math.ceil(predictedDemand + safetyStock - item.stock)
      );

      let status = "healthy";
      if (item.stock <= 0) {
        status = "out_of_stock";
      } else if (item.stock <= item.reorder_level) {
        status = "low_stock";
      } else if (
        recommendedQuantity > 0 &&
        item.stock <= predictedDemand
      ) {
        status = "stockout_risk";
      }

      return {
        ...item,
        predicted_demand: predictedDemand,
        safety_stock: safetyStock,
        recommended_quantity: recommendedQuantity,
        average_daily_demand: averageDailyDemand,
        status,
      };
    });
  }, [productInventory, forecasts]);

  // ------------------------------------------------
  // DASHBOARD METRICS
  // ------------------------------------------------

  const totalProducts = productInventory.length;

  const lowStockCount = productInventory.filter(
    (item) => item.stock > 0 && item.stock <= item.reorder_level
  ).length;

  const outOfStockCount = productInventory.filter(
    (item) => item.stock <= 0
  ).length;

  const stockoutRiskCount = recommendations.filter(
    (item) => item.status === "stockout_risk"
  ).length;

  const totalPredictedDemand = forecasts.reduce(
    (sum, item) => sum + item.total_predicted_demand,
    0
  );

  const reorderCount = recommendations.filter(
    (item) => item.recommended_quantity > 0
  ).length;

  // ------------------------------------------------
  // FILTERING
  // ------------------------------------------------

  const filteredRecommendations = useMemo(() => {
    const q = search.trim().toLowerCase();

    return recommendations.filter((item) => {
      const matchesSearch =
        !q ||
        item.product_name.toLowerCase().includes(q) ||
        item.product_id.toLowerCase().includes(q);

      const matchesFilter =
        filter === "all" ||
        (filter === "low" && item.status === "low_stock") ||
        (filter === "out" && item.status === "out_of_stock") ||
        (filter === "risk" && item.status === "stockout_risk") ||
        (filter === "reorder" && item.recommended_quantity > 0);

      return matchesSearch && matchesFilter;
    });
  }, [recommendations, search, filter]);

  // ------------------------------------------------
  // DAILY FORECAST CHART DATA
  // ------------------------------------------------

  const chartData = useMemo(() => {
    const daily = new Map<string, number>();

    forecasts.forEach((product) => {
      product.forecast.forEach((day) => {
        if (!day.date) return;
        daily.set(day.date, (daily.get(day.date) || 0) + day.predicted_demand);
      });
    });

    return Array.from(daily.entries())
      .map(([date, demand]) => ({ date, demand }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [forecasts]);

  const maxDemand = Math.max(1, ...chartData.map((item) => item.demand));

  // ------------------------------------------------
  // EVALUATION METRIC CARDS
  // ------------------------------------------------

  const evaluationMetrics = evaluation?.macro_average_metrics;

  const evaluationMetricCards = [
    {
      title: "MAE",
      value: formatMetric(evaluationMetrics?.mae),
      description: "Average absolute error in units.",
    },
    {
      title: "RMSE",
      value: formatMetric(evaluationMetrics?.rmse),
      description: "Penalizes larger prediction errors.",
    },
    {
      title: "MAPE",
      value: formatMetric(evaluationMetrics?.mape, "%"),
      description: "Percentage error on nonzero-demand days.",
    },
    {
      title: "WAPE",
      value: formatMetric(evaluationMetrics?.wape, "%"),
      description: "Weighted percentage forecasting error.",
    },
    {
      title: "sMAPE",
      value: formatMetric(evaluationMetrics?.smape, "%"),
      description: "Symmetric percentage error.",
    },
    {
      title: "Forecast Bias",
      value: formatMetric(evaluationMetrics?.forecast_bias),
      description: "Positive = overforecast; negative = underforecast.",
    },
  ];

  // ------------------------------------------------
  // LOADING
  // ------------------------------------------------

  if (loading) {
    return (
      <div
        className="min-h-[400px] flex items-center justify-center"
        role="status"
        aria-live="polite"
      >
        <div className="text-center">
          <RefreshCw
            className="w-8 h-8 animate-spin mx-auto text-blue-600"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm text-gray-500">
            Loading AI inventory data...
          </p>
        </div>
      </div>
    );
  }

  // ------------------------------------------------
  // PAGE
  // ------------------------------------------------

  return (
    <div className="space-y-6 p-3 sm:p-5 max-w-full overflow-x-hidden">
      {/* HEADER */}
      <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <BrainCircuit
              className="w-7 h-7 text-blue-600 shrink-0"
              aria-hidden="true"
            />
            <h1 className="text-2xl font-bold truncate">
              AI Inventory Management
            </h1>
          </div>

          <p className="text-sm text-gray-500 mt-1">
            Predict product demand, identify stock risks, and plan inventory
            replenishment.
          </p>

          {lastUpdated && (
            <p className="text-xs text-gray-400 mt-2">
              Last updated: {lastUpdated.toLocaleString()}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            value={horizon}
            onChange={(e) => setHorizon(Number(e.target.value))}
            aria-label="Forecast horizon"
            className="border rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:border-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value={7}>Next 7 days</option>
            <option value={14}>Next 14 days</option>
            <option value={30}>Next 30 days</option>
          </select>

          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={refreshing}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <RefreshCw
              className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>
      </header>

      {/* ERRORS */}
      {inventoryError && (
        <div
          role="alert"
          className="p-4 rounded-lg bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 text-sm"
        >
          <AlertTriangle className="inline w-4 h-4 mr-2" aria-hidden="true" />
          Inventory: {inventoryError}
        </div>
      )}

      {forecastError && (
        <div
          role="alert"
          className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-400 text-sm"
        >
          <AlertTriangle className="inline w-4 h-4 mr-2" aria-hidden="true" />
          Forecasting: {forecastError}
        </div>
      )}

      {/* METRIC CARDS */}
      <section
        aria-label="Inventory summary"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <MetricCard
          title="Total Products"
          value={totalProducts}
          icon={<Package className="w-6 h-6 text-blue-600" />}
          description="Products in inventory"
        />

        <MetricCard
          title="Low Stock"
          value={lowStockCount}
          icon={<AlertTriangle className="w-6 h-6 text-amber-500" />}
          description="At or below reorder level"
        />

        <MetricCard
          title="Out of Stock"
          value={outOfStockCount}
          icon={<PackageX className="w-6 h-6 text-red-500" />}
          description="Products with zero stock"
        />

        <MetricCard
          title="Predicted Demand"
          value={Math.ceil(totalPredictedDemand)}
          icon={<BrainCircuit className="w-6 h-6 text-purple-600" />}
          description={`Expected units in ${horizon} days`}
        />
      </section>

      {/* RISK SUMMARY */}
      <section
        aria-label="Risk summary"
        className="grid grid-cols-1 md:grid-cols-2 gap-4"
      >
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5">
          <div className="flex items-center gap-2 mb-3">
            <TrendingDown
              className="w-5 h-5 text-orange-500 shrink-0"
              aria-hidden="true"
            />
            <h2 className="font-semibold">Stockout Risk</h2>
          </div>
          <p className="text-3xl font-bold">{stockoutRiskCount}</p>
          <p className="text-sm text-gray-500 mt-1">
            Products whose current stock is below their predicted demand.
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5">
          <div className="flex items-center gap-2 mb-3">
            <Warehouse
              className="w-5 h-5 text-blue-500 shrink-0"
              aria-hidden="true"
            />
            <h2 className="font-semibold">Replenishment Recommendations</h2>
          </div>
          <p className="text-3xl font-bold">{reorderCount}</p>
          <p className="text-sm text-gray-500 mt-1">
            Products with a positive recommended replenishment quantity.
          </p>
        </div>
      </section>

      {/* DEMAND FORECAST CHART */}
      <section className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-5">
          <div className="min-w-0">
            <h2 className="font-bold text-lg">Predicted Demand</h2>
            <p className="text-sm text-gray-500">
              Combined daily demand forecast across products
            </p>
          </div>

          <span className="text-xs px-3 py-1.5 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 whitespace-nowrap self-start sm:self-auto">
            {horizon}-day forecast
          </span>
        </div>

        {chartData.length === 0 ? (
          <div className="py-12 text-center">
            <CalendarDays
              className="w-10 h-10 mx-auto text-gray-300 mb-3"
              aria-hidden="true"
            />
            <p className="text-sm text-gray-500">
              No forecast data available.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto -mx-2 px-2">
            <div className="min-w-[480px] h-64 flex items-end gap-2 sm:gap-3 border-b border-gray-200 dark:border-gray-700 px-2">
              {chartData.map((day) => {
                const height = Math.max(3, (day.demand / maxDemand) * 190);

                return (
                  <div
                    key={day.date}
                    className="flex-1 min-w-0 h-full flex flex-col justify-end items-center gap-2"
                  >
                    <span className="text-xs text-gray-500">
                      {day.demand.toFixed(1)}
                    </span>

                    <div
                      title={`${day.date}: ${day.demand.toFixed(2)} units`}
                      className="w-full max-w-12 rounded-t-md bg-blue-500 hover:bg-blue-600 transition-colors"
                      style={{ height: `${height}px` }}
                    />

                    <span className="text-[10px] text-gray-500 whitespace-nowrap pb-2">
                      {new Date(`${day.date}T00:00:00`).toLocaleDateString(
                        undefined,
                        { month: "short", day: "numeric" }
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* REORDER RECOMMENDATIONS */}
      <section className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden">
        <div className="p-5 border-b border-gray-200 dark:border-gray-800">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-lg font-bold">AI Reorder Recommendations</h2>
              <p className="text-sm text-gray-500 mt-1">
                Review predicted demand and recommended replenishment
                quantities. Click a product to manage it or apply the AI stock
                suggestion.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative">
                <Search
                  className="absolute left-3 top-2.5 w-4 h-4 text-gray-400"
                  aria-hidden="true"
                />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search products..."
                  aria-label="Search products"
                  className="w-full sm:w-52 pl-9 pr-3 py-2 border rounded-lg text-sm bg-white dark:bg-gray-900 dark:border-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                aria-label="Filter products"
                className="border rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:border-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">All products</option>
                <option value="low">Low stock</option>
                <option value="out">Out of stock</option>
                <option value="risk">Stockout risk</option>
                <option value="reorder">Needs reorder</option>
              </select>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800/60 text-gray-500">
              <tr>
                <th className="text-left px-5 py-3 font-medium">Product</th>
                <th className="text-center px-4 py-3 font-medium whitespace-nowrap">
                  Current Stock
                </th>
                <th className="text-center px-4 py-3 font-medium whitespace-nowrap">
                  Reorder Level
                </th>
                <th className="text-center px-4 py-3 font-medium whitespace-nowrap">
                  Predicted Demand
                </th>
                <th className="text-center px-4 py-3 font-medium whitespace-nowrap">
                  Recommended Order
                </th>
                <th className="text-center px-4 py-3 font-medium">Status</th>
                <th className="text-center px-4 py-3 font-medium">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {filteredRecommendations.map((item) => (
                <tr
                  key={item.product_id}
                  className="hover:bg-gray-50 dark:hover:bg-gray-800/40"
                >
                  <td className="px-5 py-4">
                    <button
                      type="button"
                      onClick={() =>
                        openProductManagement(item.product_id)
                      }
                      className="font-medium text-left hover:text-blue-600 dark:hover:text-blue-400 hover:underline focus:outline-none"
                      title="Open in Product Management"
                    >
                      {item.product_name}
                    </button>
                    <p className="text-xs text-gray-400 mt-1 truncate max-w-[220px]">
                      {item.product_id}
                    </p>
                  </td>

                  <td className="text-center px-4 py-4 font-semibold">
                    {item.stock}
                  </td>

                  <td className="text-center px-4 py-4">
                    {item.reorder_level}
                  </td>

                  <td className="text-center px-4 py-4">
                    {item.predicted_demand.toFixed(1)}
                  </td>

                  <td className="text-center px-4 py-4 whitespace-nowrap">
                    {item.recommended_quantity > 0 ? (
                      <span className="font-bold text-blue-600 dark:text-blue-400">
                        {item.recommended_quantity} units
                      </span>
                    ) : (
                      <span className="text-gray-400">No reorder</span>
                    )}
                  </td>

                  <td className="text-center px-4 py-4">
                    <StatusBadge status={item.status} />
                  </td>

                  <td className="text-center px-4 py-4 whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          openProductManagement(item.product_id)
                        }
                        className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1.5 rounded border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        title="Edit product details & stock manually"
                      >
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        Manage
                      </button>

                      {item.recommended_quantity > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            openProductManagement(
                              item.product_id,
                              item.recommended_quantity
                            )
                          }
                          className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1.5 rounded bg-blue-600 text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          title={`Open product and auto-add +${item.recommended_quantity} stock`}
                        >
                          +{item.recommended_quantity} Stock
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}

              {filteredRecommendations.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="text-center py-12 text-gray-500"
                  >
                    No matching inventory products found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="p-4 border-t border-gray-200 dark:border-gray-800 text-xs text-gray-500">
          Showing {filteredRecommendations.length} of {recommendations.length}{" "}
          products.
        </div>
      </section>

      {/* AI MODEL EVALUATION */}
      <section className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden">
        <div className="p-5 border-b border-gray-200 dark:border-gray-800">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <BrainCircuit
                  className="w-5 h-5 text-purple-600 shrink-0"
                  aria-hidden="true"
                />
                <h2 className="text-lg font-bold">AI Model Evaluation</h2>
              </div>

              <p className="text-sm text-gray-500 mt-1">
                Historical backtesting performance of the demand forecasting
                model.
              </p>
            </div>

            <span className="text-xs px-3 py-1.5 rounded-full bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300 whitespace-nowrap self-start sm:self-auto">
              {horizon}-day evaluation
            </span>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {evaluationError && (
            <div
              role="alert"
              className="p-4 rounded-lg bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-400"
            >
              <AlertTriangle
                className="inline w-4 h-4 mr-2"
                aria-hidden="true"
              />
              {evaluationError}
            </div>
          )}

          {!evaluationError && !evaluation && (
            <p className="text-sm text-gray-500">
              Evaluation results are not available.
            </p>
          )}

          {evaluation && (
            <>
              {/* EVALUATION SUMMARY */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-lg bg-blue-50 dark:bg-blue-950/30 p-4">
                  <p className="text-sm text-gray-500">Evaluated Products</p>
                  <p className="text-3xl font-bold mt-2">
                    {evaluation.evaluated_products}
                  </p>
                </div>

                <div className="rounded-lg bg-green-50 dark:bg-green-950/30 p-4">
                  <p className="text-sm text-gray-500">Evaluation Days</p>
                  <p className="text-3xl font-bold mt-2">
                    {evaluation.products.reduce(
                      (sum, item) => sum + (item.evaluated_days || 0),
                      0
                    )}
                  </p>
                </div>

                <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 p-4">
                  <p className="text-sm text-gray-500">
                    Insufficient History
                  </p>
                  <p className="text-3xl font-bold mt-2">
                    {evaluation.insufficient_data_products}
                  </p>
                </div>
              </div>

              {evaluation.evaluated_products > 0 ? (
                <>
                  {/* METRIC CARDS */}
                  <div>
                    <h3 className="font-semibold mb-3">
                      Overall Evaluation Metrics
                    </h3>

                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                      {evaluationMetricCards.map((metric) => (
                        <div
                          key={metric.title}
                          className="rounded-lg border border-gray-200 dark:border-gray-800 p-4"
                        >
                          <p className="text-sm text-gray-500">
                            {metric.title}
                          </p>
                          <p className="text-2xl font-bold mt-2">
                            {metric.value}
                          </p>
                          <p className="text-xs text-gray-400 mt-2">
                            {metric.description}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* METHOD USAGE */}
                  <div className="rounded-lg border border-gray-200 dark:border-gray-800 p-4">
                    <h3 className="font-semibold mb-3">
                      Forecasting Methods Evaluated
                    </h3>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <p className="text-sm text-gray-500">
                          Random Forest
                        </p>
                        <p className="text-xl font-bold mt-1">
                          {evaluation.products.reduce(
                            (sum, item) =>
                              sum +
                              (item.method_counts?.random_forest || 0),
                            0
                          )}
                        </p>
                        <p className="text-xs text-gray-400">
                          Evaluation windows
                        </p>
                      </div>

                      <div>
                        <p className="text-sm text-gray-500">
                          Moving Average
                        </p>
                        <p className="text-xl font-bold mt-1">
                          {evaluation.products.reduce(
                            (sum, item) =>
                              sum +
                              (item.method_counts?.moving_average || 0),
                            0
                          )}
                        </p>
                        <p className="text-xs text-gray-400">
                          Evaluation windows
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* PER PRODUCT RESULTS */}
                  <div>
                    <h3 className="font-semibold mb-3">
                      Product Evaluation Results
                    </h3>

                    <div className="overflow-x-auto border border-gray-200 dark:border-gray-800 rounded-lg">
                      <table className="min-w-full text-sm">
                        <thead className="bg-gray-50 dark:bg-gray-800/60 text-gray-500">
                          <tr>
                            <th className="text-left px-4 py-3">Product</th>
                            <th className="text-center px-4 py-3 whitespace-nowrap">
                              Evaluated Days
                            </th>
                            <th className="text-center px-4 py-3">MAE</th>
                            <th className="text-center px-4 py-3">RMSE</th>
                            <th className="text-center px-4 py-3">MAPE</th>
                            <th className="text-center px-4 py-3">WAPE</th>
                            <th className="text-center px-4 py-3">Status</th>
                          </tr>
                        </thead>

                        <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                          {evaluation.products.map((item) => (
                            <tr key={item.product_id}>
                              <td className="px-4 py-3">
                                <button
                                  type="button"
                                  onClick={() =>
                                    openProductManagement(item.product_id)
                                  }
                                  className="font-medium text-left hover:text-blue-600 dark:hover:text-blue-400 hover:underline focus:outline-none"
                                >
                                  {item.product_name}
                                </button>
                                <p className="text-xs text-gray-400 truncate max-w-[200px]">
                                  {item.product_id}
                                </p>
                              </td>

                              <td className="text-center px-4 py-3">
                                {item.evaluated_days ?? "—"}
                              </td>

                              <td className="text-center px-4 py-3">
                                {formatMetric(item.metrics?.mae)}
                              </td>

                              <td className="text-center px-4 py-3">
                                {formatMetric(item.metrics?.rmse)}
                              </td>

                              <td className="text-center px-4 py-3">
                                {formatMetric(item.metrics?.mape, "%")}
                              </td>

                              <td className="text-center px-4 py-3">
                                {formatMetric(item.metrics?.wape, "%")}
                              </td>

                              <td className="text-center px-4 py-3">
                                {item.success ? (
                                  <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-semibold bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-400 whitespace-nowrap">
                                    Evaluated
                                  </span>
                                ) : (
                                  <span
                                    title={item.message}
                                    className="inline-flex px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 whitespace-nowrap cursor-help"
                                  >
                                    Insufficient data
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              ) : (
                <div className="rounded-lg bg-amber-50 dark:bg-amber-950/20 p-4 text-sm text-amber-800 dark:text-amber-300">
                  Not enough historical sales data is available to evaluate the
                  forecasting models yet.
                </div>
              )}

              {/* EXPLANATION */}
              <div className="rounded-lg bg-blue-50 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900 p-4 text-sm text-blue-800 dark:text-blue-300">
                <div className="flex gap-2">
                  <BrainCircuit
                    className="w-5 h-5 shrink-0"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold">
                      Understanding the evaluation
                    </p>
                    <p className="mt-1 leading-relaxed">
                      Evaluation uses rolling historical backtesting. The
                      model learns from earlier sales records and predicts
                      subsequent days. Predictions are compared against
                      actual recorded demand. Lower MAE, RMSE, MAPE, WAPE and
                      sMAPE generally indicate better performance. Positive
                      forecast bias indicates overforecasting, while negative
                      bias indicates underforecasting.
                    </p>
                    <p className="mt-2 leading-relaxed">
                      MAPE excludes days with zero actual demand. Products
                      without sufficient historical data are excluded from
                      the overall metric averages.
                    </p>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </section>

      {/* FORECAST DETAILS */}
      <section className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden">
        <div className="p-5 border-b border-gray-200 dark:border-gray-800">
          <h2 className="text-lg font-bold">Forecast Details</h2>
          <p className="text-sm text-gray-500 mt-1">
            Forecasting method and historical sales information.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800/60 text-gray-500">
              <tr>
                <th className="text-left px-5 py-3">Product</th>
                <th className="text-center px-4 py-3 whitespace-nowrap">
                  Method
                </th>
                <th className="text-center px-4 py-3 whitespace-nowrap">
                  Historical Days
                </th>
                <th className="text-center px-4 py-3 whitespace-nowrap">
                  Historical Units
                </th>
                <th className="text-center px-4 py-3 whitespace-nowrap">
                  Daily Average
                </th>
                <th className="text-center px-4 py-3 whitespace-nowrap">
                  Predicted Units
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {forecasts.map((item) => (
                <tr key={item.product_id}>
                  <td className="px-5 py-4">
                    <button
                      type="button"
                      onClick={() =>
                        openProductManagement(item.product_id)
                      }
                      className="font-medium text-left hover:text-blue-600 dark:hover:text-blue-400 hover:underline focus:outline-none"
                    >
                      {item.product_name}
                    </button>
                  </td>
                  <td className="px-4 py-4 text-center">
                    <span className="px-2 py-1 rounded bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300 text-xs whitespace-nowrap">
                      {item.method.replace(/_/g, " ")}
                    </span>
                  </td>
                  <td className="px-4 py-4 text-center">
                    {item.historical_days}
                  </td>
                  <td className="px-4 py-4 text-center">
                    {item.total_historical_units}
                  </td>
                  <td className="px-4 py-4 text-center">
                    {item.average_daily_demand.toFixed(2)}
                  </td>
                  <td className="px-4 py-4 text-center font-semibold">
                    {item.total_predicted_demand.toFixed(2)}
                  </td>
                </tr>
              ))}

              {forecasts.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="text-center py-10 text-gray-500"
                  >
                    No forecasting results available.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* INFORMATION */}
      <div className="rounded-lg bg-blue-50 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900 p-4 text-sm text-blue-800 dark:text-blue-300">
        <div className="flex gap-2">
          <BrainCircuit
            className="w-5 h-5 shrink-0"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold">About AI recommendations</p>
            <p className="mt-1 leading-relaxed">
              Recommended order quantity is calculated using predicted
              demand, a three-day safety-stock allowance, and current
              inventory. It is a planning estimate, not an automatically
              submitted supplier order. Use the <strong>Manage</strong> or{" "}
              <strong>+X Stock</strong> buttons to jump directly into the
              product management modal.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

// --------------------------------------------------
// METRIC CARD
// --------------------------------------------------

function MetricCard({
  title,
  value,
  icon,
  description,
}: {
  title: string;
  value: number;
  icon: React.ReactNode;
  description: string;
}) {
  return (
    <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 min-w-0">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-gray-500 truncate">{title}</p>
          <p className="text-3xl font-bold mt-2 truncate">
            {value.toLocaleString()}
          </p>
        </div>

        <div className="w-12 h-12 rounded-xl bg-gray-50 dark:bg-gray-800 flex items-center justify-center shrink-0">
          {icon}
        </div>
      </div>

      <p className="text-xs text-gray-400 mt-3">{description}</p>
    </div>
  );
}