import { useCallback, useEffect, useState } from "react";
import {
  Search,
  ShoppingCart,
  Package,
  ClipboardList,
  Truck,
  RefreshCw,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Clock,
  X,
  ArrowLeft,
  Boxes,
} from "lucide-react";
import api from "../../api/axios";

// â”€â”€â”€ Types â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
type CartItem = {
  id: number;
  quantity: number;
  unit_price?: number | string;
  product_name?: string;
  sku?: string;
  wholesale_price?: number | string;
  name?: string;
  product?: {
    id: number;
    name: string;
    wholesale_price?: number | string;
    sku?: string;
  };
};

type OrderItem = {
  id: number;
  product_name?: string;
  snapshot_product_name?: string;
  sku?: string;
  quantity: number;
  delivered_quantity?: number;
  unit_price?: number | string;
  line_total?: number | string;
  total?: number | string;
};

type SupplierOrder = {
  id: number;
  supplier_order_id?: string;
  reference_number?: string;
  status?: string;
  total_amount?: number | string;
  total?: number | string;
  currency?: string;
  payment_status?: string;
  tracking_number?: string;
  tracking_carrier?: string;
  created_at?: string;
  items?: OrderItem[];
  item_count?: number;
};

type ReceiptRow = {
  purchase_order_item: number;
  product_name: string;
  sku: string;
  ordered_quantity: number;
  previously_delivered: number;
  received_quantity: number;
  damaged_quantity: number;
};

type SupplierProduct = {
  id: number | string;
  supplier_product_id?: number | string;
  name?: string;
  product_name?: string;
  sku?: string;
  supplier_sku?: string;
  image?: string;
  image_url?: string;
  wholesale_price?: number | string;
  price?: number | string;
  currency?: string;
  available_stock?: number;
  stock?: number;
  minimum_order_quantity?: number;
  status?: string;
  is_published?: boolean;
};

// â”€â”€â”€ Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const ENDPOINTS = {
  connection: "/store/supplier/connection/",
  catalog: "/store/supplier/catalog/",
  categories: "/store/supplier/categories/",
  cart: "/store/supplier/cart/",
  checkout: "/store/supplier/checkout/",
  orders: "/store/supplier/orders/",
  orderDetail: (id: number | string) => `/store/supplier/orders/${id}/`,
  receive: (id: number | string) => `/store/supplier/orders/${id}/receive/`,
};

const money = (value: unknown, currency = "ETB") =>
  `${currency} ${Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const dateText = (value?: string) => {
  if (!value) return "â€”";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

const getError = (error: any): string => {
  const data = error?.response?.data;
  if (typeof data === "string") return data;
  if (data?.detail) return data.detail;
  if (data?.error) return data.error;
  if (data && typeof data === "object") {
    return Object.entries(data)
      .map(
        ([key, value]) =>
          `${key}: ${Array.isArray(value) ? value.join(", ") : String(value)}`
      )
      .join(" | ");
  }
  return error?.message || "Something went wrong.";
};

const unwrapList = (data: any): any[] => {
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") {
    for (const key of ["results", "items", "products", "data", "objects"]) {
      const value = (data as any)[key];
      if (Array.isArray(value)) return value;
      if (value && typeof value === "object") {
        const nested = unwrapList(value);
        if (nested.length) return nested;
      }
    }
  }
  return [];
};

const statusClass = (status?: string) => {
  const value = String(status || "").toLowerCase();
  if (["delivered", "approved", "paid", "succeeded"].includes(value))
    return "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300";
  if (
    ["shipped", "processing", "confirmed", "partially_delivered"].includes(
      value
    )
  )
    return "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300";
  if (["cancelled", "rejected", "failed", "suspended"].includes(value))
    return "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300";
  return "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300";
};

function StatusBadge({ value }: { value?: string }) {
  return (
    <span
      className={`inline-flex rounded-full px-2 py-1 text-[10px] font-semibold capitalize ${statusClass(
        value
      )}`}
    >
      {String(value || "unknown").replaceAll("_", " ")}
    </span>
  );
}

function EmptyState({ icon: Icon = Package, title, description }: any) {
  return (
    <div className="flex flex-col items-center justify-center py-14 text-center w-full">
      <Icon size={35} className="mb-3 text-gray-400" />
      <p className="font-semibold text-gray-700 dark:text-gray-200">{title}</p>
      <p className="mt-1 text-sm text-gray-500">{description}</p>
    </div>
  );
}

function Message({ message, onClose }: any) {
  if (!message) return null;
  return (
    <div
      className={`mb-4 flex items-start gap-2 rounded-lg border p-3 text-sm ${
        message.type === "success"
          ? "border-green-200 bg-green-50 text-green-700 dark:border-green-900 dark:bg-green-900/20 dark:text-green-300"
          : "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-900/20 dark:text-red-300"
      }`}
    >
      {message.type === "success" ? (
        <CheckCircle2 size={17} className="mt-0.5 shrink-0" />
      ) : (
        <AlertCircle size={17} className="mt-0.5 shrink-0" />
      )}
      <span className="flex-1">{message.text}</span>
      <button type="button" onClick={onClose}>
        <X size={15} />
      </button>
    </div>
  );
}

export default function SupplierApi() {
  const [tab, setTab] = useState("catalog");

  const [connection, setConnection] = useState<any>(null);
  const [products, setProducts] = useState<SupplierProduct[]>([]);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [orders, setOrders] = useState<SupplierOrder[]>([]);

  const [selectedOrder, setSelectedOrder] = useState<SupplierOrder | null>(
    null
  );
  const [receivingOrder, setReceivingOrder] = useState<SupplierOrder | null>(
    null
  );
  const [receiptRows, setReceiptRows] = useState<ReceiptRow[]>([]);

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [categories, setCategories] = useState<any[]>([]);

  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [message, setMessage] = useState<{ type: string; text: string } | null>(
    null
  );
  const [notes, setNotes] = useState("");

  const showMessage = (type: string, text: string) =>
    setMessage({ type, text });

  // â”€â”€â”€ Loaders â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const loadConnection = useCallback(async () => {
    try {
      const response = await api.get(ENDPOINTS.connection);
      // backend returns { connection: {...}, supplier: {...} }
      // unwrap it correctly so the UI sees the connection object
      setConnection(response.data?.connection || response.data || null);
    } catch (error) {
      setConnection(null);
      throw error;
    }
  }, []);

  const loadCategories = useCallback(async () => {
    try {
      const response = await api.get(ENDPOINTS.categories);
      setCategories(unwrapList(response.data));
    } catch {
      setCategories([]);
    }
  }, []);

  const loadCatalog = useCallback(async () => {
    const response = await api.get(ENDPOINTS.catalog, {
      params: {
        search: search.trim() || undefined,
        category: category || undefined,
      },
    });
    const data = response.data || {};
    setProducts(unwrapList(data));
  }, [search, category]);

  const loadCart = useCallback(async () => {
    const response = await api.get(ENDPOINTS.cart);
    const data = response.data || {};
    setCartItems(unwrapList(data.items || data) as CartItem[]);
  }, []);

  const loadOrders = useCallback(async () => {
    const response = await api.get(ENDPOINTS.orders);
    setOrders(unwrapList(response.data) as SupplierOrder[]);
  }, []);

    const loadInitial = useCallback(async () => {
    setLoading(true);
    try {
      const results = await Promise.allSettled([
        loadConnection(),
        loadCategories(),
        loadCatalog(),
        loadCart(),
        loadOrders(),
      ]);
      const failures = results.filter(
        (r): r is PromiseRejectedResult => r.status === "rejected"
      );
      if (failures.length) {
        showMessage(
          "error",
          failures.map((f) => getError(f.reason)).join(" | ")
        );
      }
    } finally {
      setLoading(false);
    }
  }, [loadConnection, loadCategories, loadCatalog, loadCart, loadOrders]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);
  const refreshCurrentTab = async () => {
    setLoading(true);
    try {
      if (tab === "catalog") await loadCatalog();
      if (tab === "cart") await loadCart();
      if (tab === "orders" || tab === "receiving") await loadOrders();
      showMessage("success", "Data refreshed.");
    } catch (error) {
      showMessage("error", getError(error));
    } finally {
      setLoading(false);
    }
  };

  // â”€â”€â”€ Cart actions â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const addToCart = async (product: SupplierProduct) => {
    setActionLoading(true);
    setMessage(null);
    try {
      const productId = product.id ?? product.supplier_product_id;
      if (productId == null) throw new Error("Product has no ID.");

      await api.post(ENDPOINTS.cart, {
        product: productId,
        quantity: Number(product.minimum_order_quantity || 1),
      });

      await loadCart();
      showMessage(
        "success",
        `${product.name || product.product_name || "Product"} added to cart.`
      );
    } catch (error) {
      showMessage("error", getError(error));
    } finally {
      setActionLoading(false);
    }
  };

  const updateCartQuantity = async (item: CartItem, quantity: number) => {
    if (quantity < 1) return;
    setActionLoading(true);
    try {
      await api.patch(`${ENDPOINTS.cart}items/${item.id}/`, { quantity });
      await loadCart();
    } catch (error) {
      showMessage("error", getError(error));
    } finally {
      setActionLoading(false);
    }
  };

  const removeCartItem = async (item: CartItem) => {
    if (!window.confirm("Remove this item from your supplier cart?")) return;
    setActionLoading(true);
    try {
      await api.delete(`${ENDPOINTS.cart}items/${item.id}/`);
      await loadCart();
      showMessage("success", "Item removed from cart.");
    } catch (error) {
      showMessage("error", getError(error));
    } finally {
      setActionLoading(false);
    }
  };

  const checkout = async () => {
    if (!cartItems.length) {
      showMessage("error", "Your supplier cart is empty.");
      return;
    }
    if (!window.confirm("Submit this wholesale order to the supplier?")) return;

    setActionLoading(true);
    setMessage(null);
    try {
      await api.post(ENDPOINTS.checkout, { notes });
      await Promise.all([loadCart(), loadOrders()]);
      setNotes("");
      setTab("orders");
      showMessage("success", "Wholesale order submitted successfully.");
    } catch (error) {
      showMessage("error", getError(error));
    } finally {
      setActionLoading(false);
    }
  };

  // â”€â”€â”€ Order actions â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const loadLocalOrder = async (
    order: SupplierOrder
  ): Promise<SupplierOrder> => {
    const localId = order.id;
    if (localId == null) throw new Error("Order has no local ID.");

    const response = await api.get(ENDPOINTS.orderDetail(localId));
    return response.data as SupplierOrder;
  };

  const openOrder = async (order: SupplierOrder) => {
    setActionLoading(true);
    try {
      const fullOrder = await loadLocalOrder(order);
      setSelectedOrder(fullOrder);
    } catch (error) {
      showMessage("error", getError(error));
    } finally {
      setActionLoading(false);
    }
  };

  const startReceiving = async (order: SupplierOrder) => {
    setActionLoading(true);
    setMessage(null);
    try {
      const fullOrder = await loadLocalOrder(order);
      const items = Array.isArray(fullOrder.items) ? fullOrder.items : [];

      if (!items.length) {
        showMessage("error", "This order has no items to receive.");
        return;
      }

      const rows: ReceiptRow[] = items.map((item) => ({
        purchase_order_item: item.id,
        product_name:
          item.product_name || item.snapshot_product_name || "Product",
        sku: item.sku || "",
        ordered_quantity: Number(item.quantity || 0),
        previously_delivered: Number(item.delivered_quantity || 0),
        received_quantity: 0,
        damaged_quantity: 0,
      }));

      setReceivingOrder(fullOrder);
      setReceiptRows(rows);
      setSelectedOrder(null);
      setTab("receiving");
    } catch (error) {
      showMessage("error", getError(error));
    } finally {
      setActionLoading(false);
    }
  };

  const changeReceiptRow = (
    index: number,
    field: keyof ReceiptRow,
    value: string
  ) => {
    setReceiptRows((previous) =>
      previous.map((row, rowIndex) =>
        rowIndex === index
          ? { ...row, [field]: Math.max(0, Number(value || 0)) }
          : row
      )
    );
  };

  const submitReceipt = async () => {
    if (!receivingOrder) return;

    if (!receiptRows.some((row) => row.received_quantity > 0)) {
      showMessage("error", "Enter at least one received quantity.");
      return;
    }

    for (const row of receiptRows) {
      const remaining = row.ordered_quantity - row.previously_delivered;
      if (row.received_quantity > remaining) {
        showMessage(
          "error",
          `${row.product_name}: received quantity exceeds the remaining ordered quantity.`
        );
        return;
      }
      if (row.damaged_quantity > row.received_quantity) {
        showMessage(
          "error",
          `${row.product_name}: damaged quantity cannot exceed received quantity.`
        );
        return;
      }
    }

    const payload = {
      items: receiptRows
        .filter((row) => row.received_quantity > 0)
        .map((row) => ({
          purchase_order_item: row.purchase_order_item,
          received_quantity: row.received_quantity,
          damaged_quantity: row.damaged_quantity,
        })),
    };

    if (!window.confirm("Confirm physical receipt of these goods?")) return;

    setActionLoading(true);
    setMessage(null);
    try {
      await api.post(ENDPOINTS.receive(receivingOrder.id), payload);
      setReceivingOrder(null);
      setReceiptRows([]);
      await loadOrders();
      showMessage(
        "success",
        "Goods receipt recorded. Only accepted quantities should be added to local inventory."
      );
    } catch (error) {
      showMessage("error", getError(error));
    } finally {
      setActionLoading(false);
    }
  };

  const canReceive = (order: SupplierOrder) =>
    ["shipped", "partially_delivered", "delivered"].includes(
      String(order.status || "").toLowerCase()
    );

  // â”€â”€â”€ Derived values â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const cartTotal = cartItems.reduce((sum, item) => {
    const price = Number(
      item.unit_price || item.product?.wholesale_price || item.wholesale_price || 0
    );
    return sum + price * Number(item.quantity || 0);
  }, 0);

  const cartCount = cartItems.reduce(
    (sum, item) => sum + Number(item.quantity || 0),
    0
  );

  const navItems = [
    { id: "catalog", label: "Catalog", icon: Package },
    { id: "cart", label: "Cart", icon: ShoppingCart },
    { id: "orders", label: "Orders", icon: ClipboardList },
    { id: "receiving", label: "Receiving", icon: Truck },
  ];

  return (
    <div className="flex h-[calc(100vh-64px)] w-full flex-col overflow-hidden bg-gray-50 p-3 dark:bg-gray-950 md:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h5 className="text-xl font-bold text-gray-900 dark:text-white">
            Supplier Integration
          </h5>
          <p className="mt-1 text-xs text-gray-500">
            Browse wholesale products, order stock, and record physical
            deliveries.
          </p>
        </div>
        <button
          type="button"
          onClick={refreshCurrentTab}
          disabled={loading || actionLoading}
          className="flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200"
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      <Message message={message} onClose={() => setMessage(null)} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
        <div>
          <p className="text-[10px] uppercase tracking-wide text-gray-500">
            Supplier connection
          </p>
          <p className="mt-1 text-sm font-semibold text-gray-800 dark:text-white">
            {connection?.supplier_name || connection?.name || "Supplier"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge
            value={
              connection?.status ||
              (connection?.is_active ? "connected" : "not configured")
            }
          />
          <span className="text-xs text-gray-500">
            {connection?.api_base_url || ""}
          </span>
        </div>
      </div>

      <div className="mb-4 flex gap-1 overflow-x-auto border-b dark:border-gray-800">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setSelectedOrder(null);
                setReceivingOrder(null);
              }}
              className={`flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-xs font-semibold ${
                tab === item.id
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
              }`}
            >
              <Icon size={15} />
              {item.label}
              {item.id === "cart" && cartCount > 0 && (
                <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[9px] text-white">
                  {cartCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* FIXED: Made container full-width and adjusted grid */}
      <div className="min-h-0 flex-1 overflow-y-auto w-full">
        {loading ? (
          <div className="flex items-center justify-center py-20 text-sm text-gray-500">
            <RefreshCw size={16} className="mr-2 animate-spin" /> Loading
            supplier data...
          </div>
        ) : (
          <>
            {tab === "catalog" && (
              <section className="w-full">
                <div className="mb-4 flex flex-wrap gap-2">
                  <div className="relative min-w-[200px] flex-1">
                    <Search
                      size={15}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                    />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") loadCatalog();
                      }}
                      placeholder="Search supplier products or SKU..."
                      className="w-full rounded-lg border bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-500 dark:border-gray-800 dark:bg-gray-900"
                    />
                  </div>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="rounded-lg border bg-white px-3 py-2 text-sm dark:border-gray-800 dark:bg-gray-900"
                  >
                    <option value="">All categories</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={loadCatalog}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                  >
                    Search
                  </button>
                </div>

                {products.length === 0 ? (
                  <EmptyState
                    title="No supplier products found"
                    description="Try another search or check your supplier connection."
                  />
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
                    {products.map((product) => {
                      const stock = Number(
                        product.available_stock ?? product.stock ?? -1
                      );
                      // Only disable if explicitly 0, inactive, or out of stock
                      const isOutOfStock = stock === 0;
                      const isInactive =
                        product.status === "inactive" ||
                        product.is_published === false;

                      return (
                        <article
                          key={product.id}
                          className="overflow-hidden rounded-xl border bg-white dark:border-gray-800 dark:bg-gray-900 flex flex-col justify-between"
                        >
                          <div>
                            <div className="flex h-48 items-center justify-center bg-gray-100 dark:bg-gray-800">
                              {product.image || product.image_url ? (
                                <img
                                  src={product.image || product.image_url}
                                  alt={product.name || "Supplier product"}
                                  className="h-full w-full object-contain"
                                />
                              ) : (
                                <Package size={38} className="text-gray-400" />
                              )}
                            </div>
                            <div className="space-y-2 p-4">
                              <div>
                                <h3 className="line-clamp-2 text-sm font-semibold text-gray-900 dark:text-white">
                                  {product.name || product.product_name}
                                </h3>
                                <p className="mt-1 text-[11px] text-gray-500">
                                  SKU: {product.sku || product.supplier_sku || "â€”"}
                                </p>
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-bold text-blue-600">
                                  {money(
                                    product.wholesale_price || product.price,
                                    product.currency || "ETB"
                                  )}
                                </span>
                                <span className="text-[10px] text-gray-500">
                                  Available: {stock >= 0 ? stock : "â€”"}
                                </span>
                              </div>
                              <p className="text-[10px] text-gray-500">
                                Minimum order:{" "}
                                {product.minimum_order_quantity || 1}
                              </p>
                            </div>
                          </div>
                          <div className="p-4 pt-0">
                            <button
                              type="button"
                              onClick={() => addToCart(product)}
                              disabled={actionLoading || isInactive || isOutOfStock}
                              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <Plus size={14} /> Add to cart
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {tab === "cart" && (
              <section className="w-full">
                <h2 className="mb-3 text-base font-bold text-gray-900 dark:text-white">
                  Supplier cart
                </h2>
                {cartItems.length === 0 ? (
                  <EmptyState
                    icon={ShoppingCart}
                    title="Your cart is empty"
                    description="Browse the supplier catalog and add products."
                  />
                ) : (
                  <>
                    <div className="overflow-x-auto rounded-lg border bg-white dark:border-gray-800 dark:bg-gray-900">
                      <table className="w-full min-w-[650px] text-left text-xs">
                        <thead className="bg-gray-50 text-gray-500 dark:bg-gray-800">
                          <tr>
                            <th className="p-3">Product</th>
                            <th className="p-3 text-right">Unit price</th>
                            <th className="p-3 text-center">Quantity</th>
                            <th className="p-3 text-right">Subtotal</th>
                            <th className="p-3 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y dark:divide-gray-800">
                          {cartItems.map((item) => {
                            const product = item.product || item;
                            const price = Number(
                              item.unit_price || product.wholesale_price || 0
                            );
                            return (
                              <tr key={item.id}>
                                <td className="p-3">
                                  <p className="font-semibold text-gray-800 dark:text-white">
                                    {product.name || item.product_name}
                                  </p>
                                  <p className="text-[10px] text-gray-500">
                                    {product.sku || item.sku || ""}
                                  </p>
                                </td>
                                <td className="p-3 text-right">
                                  {money(price)}
                                </td>
                                <td className="p-3">
                                  <div className="flex items-center justify-center gap-2">
                                    <button
                                      type="button"
                                      disabled={
                                        actionLoading ||
                                        Number(item.quantity) <= 1
                                      }
                                      onClick={() =>
                                        updateCartQuantity(
                                          item,
                                          Number(item.quantity) - 1
                                        )
                                      }
                                      className="rounded border p-1 dark:border-gray-700"
                                    >
                                      <Minus size={12} />
                                    </button>
                                    <span className="min-w-6 text-center font-semibold">
                                      {item.quantity}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={actionLoading}
                                      onClick={() =>
                                        updateCartQuantity(
                                          item,
                                          Number(item.quantity) + 1
                                        )
                                      }
                                      className="rounded border p-1 dark:border-gray-700"
                                    >
                                      <Plus size={12} />
                                    </button>
                                  </div>
                                </td>
                                <td className="p-3 text-right font-semibold">
                                  {money(price * Number(item.quantity || 0))}
                                </td>
                                <td className="p-3 text-right">
                                  <button
                                    type="button"
                                    disabled={actionLoading}
                                    onClick={() => removeCartItem(item)}
                                    className="text-red-600"
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <div className="mt-4 flex flex-col gap-4 rounded-lg border bg-white p-4 dark:border-gray-800 dark:bg-gray-900 md:flex-row md:items-end md:justify-between">
                      <label className="flex-1 text-xs font-medium text-gray-600 dark:text-gray-300">
                        Order notes
                        <textarea
                          rows={2}
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="Optional notes for the supplier..."
                          className="mt-1 w-full rounded-lg border bg-white p-2 text-sm dark:border-gray-700 dark:bg-gray-800"
                        />
                      </label>
                      <div className="min-w-[200px]">
                        <p className="text-xs text-gray-500">
                          Estimated total
                        </p>
                        <p className="my-1 text-xl font-bold text-gray-900 dark:text-white">
                          {money(cartTotal)}
                        </p>
                        <button
                          type="button"
                          onClick={checkout}
                          disabled={actionLoading || !cartItems.length}
                          className="w-full rounded-lg bg-green-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                        >
                          {actionLoading
                            ? "Submitting..."
                            : "Place wholesale order"}
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </section>
            )}

            {tab === "orders" && (
              <section className="w-full">
                <h2 className="mb-3 text-base font-bold text-gray-900 dark:text-white">
                  Wholesale orders
                </h2>
                {orders.length === 0 ? (
                  <EmptyState
                    icon={ClipboardList}
                    title="No wholesale orders"
                    description="Orders submitted to your supplier will appear here."
                  />
                ) : (
                  <div className="space-y-3">
                    {orders.map((order) => (
                      <article
                        key={order.id || order.supplier_order_id}
                        className="rounded-lg border bg-white p-4 dark:border-gray-800 dark:bg-gray-900"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-bold text-gray-900 dark:text-white">
                              {order.reference_number ||
                                order.supplier_order_id ||
                                order.id}
                            </p>
                            <p className="mt-1 text-[11px] text-gray-500">
                              Ordered: {dateText(order.created_at)}
                            </p>
                          </div>
                          <StatusBadge value={order.status} />
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-3 text-xs md:grid-cols-4">
                          <div>
                            <p className="text-gray-500">Total</p>
                            <p className="mt-1 font-semibold">
                              {money(
                                order.total_amount || order.total,
                                order.currency || "ETB"
                              )}
                            </p>
                          </div>
                          <div>
                            <p className="text-gray-500">Payment</p>
                            <p className="mt-1 font-semibold capitalize">
                              {order.payment_status || "â€”"}
                            </p>
                          </div>
                          <div>
                            <p className="text-gray-500">Tracking</p>
                            <p className="mt-1 font-semibold">
                              {order.tracking_number || "Not assigned"}
                            </p>
                          </div>
                          <div>
                            <p className="text-gray-500">Items</p>
                            <p className="mt-1 font-semibold">
                              {order.items?.length || order.item_count || 0}
                            </p>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2 border-t pt-3 dark:border-gray-800">
                          <button
                            type="button"
                            disabled={actionLoading}
                            onClick={() => openOrder(order)}
                            className="rounded border px-3 py-1.5 text-[11px] font-semibold dark:border-gray-700"
                          >
                            View details
                          </button>
                          {canReceive(order) && (
                            <button
                              type="button"
                              onClick={() => startReceiving(order)}
                              className="rounded bg-green-600 px-3 py-1.5 text-[11px] font-semibold text-white"
                            >
                              Record received goods
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}

            {tab === "receiving" && (
              <section className="w-full">
                {receivingOrder ? (
                  <div className="rounded-lg border bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <button
                          type="button"
                          onClick={() => setReceivingOrder(null)}
                          className="mb-2 flex items-center gap-1 text-xs text-blue-600"
                        >
                          <ArrowLeft size={13} /> Back
                        </button>
                        <h2 className="text-base font-bold text-gray-900 dark:text-white">
                          Record physical receipt
                        </h2>
                        <p className="mt-1 text-xs text-gray-500">
                          Order:{" "}
                          {receivingOrder.reference_number ||
                            receivingOrder.supplier_order_id ||
                            receivingOrder.id}
                        </p>
                      </div>
                      <StatusBadge value={receivingOrder.status} />
                    </div>
                    <div className="mb-4 rounded-lg bg-yellow-50 p-3 text-xs text-yellow-800 dark:bg-yellow-900/20 dark:text-yellow-300">
                      Enter the quantities physically received. Damaged units
                      are excluded from accepted stock. Only accepted quantities
                      should increase your local inventory.
                    </div>
                    <div className="space-y-3">
                      {receiptRows.map((row, index) => {
                        const remaining =
                          row.ordered_quantity - row.previously_delivered;
                        return (
                          <div
                            key={row.purchase_order_item}
                            className="rounded-lg border p-3 dark:border-gray-700"
                          >
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <p className="text-sm font-semibold">
                                  {row.product_name}
                                </p>
                                <p className="text-[10px] text-gray-500">
                                  SKU: {row.sku || "â€”"}
                                </p>
                              </div>
                              <span className="text-xs text-gray-500">
                                Remaining: {remaining}
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                              <label className="text-[11px] text-gray-500">
                                Received quantity
                                <input
                                  type="number"
                                  min="0"
                                  max={remaining}
                                  value={row.received_quantity}
                                  onChange={(e) =>
                                    changeReceiptRow(
                                      index,
                                      "received_quantity",
                                      e.target.value
                                    )
                                  }
                                  className="mt-1 w-full rounded border bg-white px-2 py-2 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                                />
                              </label>
                              <label className="text-[11px] text-gray-500">
                                Damaged quantity
                                <input
                                  type="number"
                                  min="0"
                                  max={row.received_quantity}
                                  value={row.damaged_quantity}
                                  onChange={(e) =>
                                    changeReceiptRow(
                                      index,
                                      "damaged_quantity",
                                      e.target.value
                                    )
                                  }
                                  className="mt-1 w-full rounded border bg-white px-2 py-2 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                                />
                              </label>
                              <div className="flex flex-col justify-center rounded bg-green-50 p-2 dark:bg-green-900/20">
                                <span className="text-[10px] text-gray-500">
                                  Accepted quantity
                                </span>
                                <span className="text-lg font-bold text-green-700 dark:text-green-300">
                                  {Math.max(
                                    0,
                                    row.received_quantity -
                                      row.damaged_quantity
                                  )}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={submitReceipt}
                      className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-green-600 py-3 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                    >
                      <CheckCircle2 size={16} />
                      {actionLoading
                        ? "Recording..."
                        : "Confirm physical receipt"}
                    </button>
                  </div>
                ) : (
                  <>
                    <h2 className="mb-3 text-base font-bold text-gray-900 dark:text-white">
                      Goods receiving
                    </h2>
                    <p className="mb-4 text-xs text-gray-500">
                      Select a shipped order to record the products physically
                      received.
                    </p>
                    {orders.filter(canReceive).length === 0 ? (
                      <EmptyState
                        icon={Truck}
                        title="No orders awaiting receiving"
                        description="Shipped orders will appear here when they are ready for physical receipt."
                      />
                    ) : (
                      <div className="space-y-3">
                        {orders.filter(canReceive).map((order) => (
                          <div
                            key={order.id || order.supplier_order_id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white p-4 dark:border-gray-800 dark:bg-gray-900"
                          >
                            <div>
                              <p className="text-sm font-semibold">
                                {order.reference_number ||
                                  order.supplier_order_id ||
                                  order.id}
                              </p>
                              <p className="mt-1 text-[11px] text-gray-500">
                                {dateText(order.created_at)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => startReceiving(order)}
                              className="rounded-lg bg-green-600 px-4 py-2 text-xs font-semibold text-white"
                            >
                              Record receipt
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </section>
            )}
          </>
        )}
      </div>

      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-white shadow-xl dark:bg-gray-900">
            <div className="flex items-center justify-between border-b p-4 dark:border-gray-800">
              <div>
                <h2 className="font-bold">Order details</h2>
                <p className="mt-1 text-[11px] text-gray-500">
                  {selectedOrder.reference_number ||
                    selectedOrder.supplier_order_id ||
                    selectedOrder.id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="rounded p-1 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <X size={18} />
              </button>
            </div>
            <div className="space-y-4 overflow-y-auto p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <StatusBadge value={selectedOrder.status} />
                <span className="text-sm font-bold">
                  {money(
                    selectedOrder.total_amount || selectedOrder.total,
                    selectedOrder.currency || "ETB"
                  )}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-gray-500">Payment status</p>
                  <p className="mt-1 font-semibold">
                    {selectedOrder.payment_status || "â€”"}
                  </p>
                </div>
                <div>
                  <p className="text-gray-500">Created</p>
                  <p className="mt-1 font-semibold">
                    {dateText(selectedOrder.created_at)}
                  </p>
                </div>
                <div>
                  <p className="text-gray-500">Carrier</p>
                  <p className="mt-1 font-semibold">
                    {selectedOrder.tracking_carrier || "â€”"}
                  </p>
                </div>
                <div>
                  <p className="text-gray-500">Tracking number</p>
                  <p className="mt-1 font-semibold">
                    {selectedOrder.tracking_number || "â€”"}
                  </p>
                </div>
              </div>
              <div>
                <h3 className="mb-2 text-sm font-semibold">Ordered products</h3>
                <div className="space-y-2">
                  {(Array.isArray(selectedOrder.items)
                    ? selectedOrder.items
                    : []
                  ).map((item, index) => (
                    <div
                      key={item.id || index}
                      className="flex items-center justify-between gap-3 rounded-lg border p-3 text-xs dark:border-gray-700"
                    >
                      <div>
                        <p className="font-semibold">
                          {item.product_name || item.snapshot_product_name}
                        </p>
                        <p className="mt-1 text-gray-500">
                          SKU: {item.sku || "â€”"} Â· Qty: {item.quantity}
                        </p>
                        <p className="text-gray-500">
                          Delivered: {item.delivered_quantity || 0}
                        </p>
                      </div>
                      <p className="font-semibold">
                        {money(item.line_total || item.total)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
              {canReceive(selectedOrder) && (
                <button
                  type="button"
                  onClick={() => startReceiving(selectedOrder)}
                  className="w-full rounded-lg bg-green-600 py-2.5 text-xs font-semibold text-white"
                >
                  Record physical receipt
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
