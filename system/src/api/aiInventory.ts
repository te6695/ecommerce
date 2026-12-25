import api from "./axios";

export interface InventoryItem {
  item_key: string;
  inventory_type: "product" | "variant";
  product_id: string;
  product_name: string;
  variant_id: string | null;
  color: string;
  size: string;
  sku: string;
  stock: number;
  reorder_level: number;
}

export interface InventoryResponse {
  success: boolean;
  count: number;
  generated_at: string;
  inventory: InventoryItem[];
}

export interface DemandForecast {
  product_id: string;
  product_name: string;
  method: string;
  historical_days: number;
  total_historical_units: number;
  average_daily_demand: number;
  forecast_start_date: string;
  forecast_end_date: string;
  forecast: {
    date: string;
    predicted_demand: number;
  }[];
  total_predicted_demand: number;
  message?: string;
}

export interface ForecastResponse {
  success: boolean;
  count: number;
  forecasts: DemandForecast[];
}

export const getInventoryData = async (): Promise<InventoryResponse> => {
  const { data } = await api.get("/store/ai/inventory-data/");
  return data;
};

export const getDemandForecasts = async (
  horizon: number = 7
): Promise<ForecastResponse> => {
  const { data } = await api.get(
    "/store/ai/demand-forecast/",
    {
      params: { horizon },
    }
  );

  return data;
};