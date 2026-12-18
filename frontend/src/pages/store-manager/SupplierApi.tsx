import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Package,
  Plus,
  Minus,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  Truck,
  Upload,
  X,
} from "lucide-react";
import api from "../../api/axios";

/* ── Types ──────────────────────────────────────────────────────────── */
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
  id?: number;
  supplier_product_id?: number;
  product_name?: string;
  sku?: string;
  quantity: number;
  delivered_quantity?: number;
  unit_price?: number | string;
  line_total?: number | string;
  total?: number | string;
};

type SupplierOrder = {
  order_number?: string;
  supplier_order_id?: string;
  reference_number?: string;
  status?: string;
  payment_status?: string;
  currency?: string;
  total?: number | string;
  total_amount?: number | string;
  tracking_number?: string;
  tracking_carrier?: string;
  created_at?: string;
  updated_at?: string;
  items?: OrderItem[];
  buyer_company_name?: string;
  supplier_response?: Record<string, unknown>;
};

type ReceiptRow = {
  supplier_product_id: number;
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

type MessagePayload = { type: "success" | "error" | "info"; text: string };
type MessageState = MessagePayload | null;

/* ── Endpoints ──────────────────────────────────────────────────────── */
const ENDPOINTS = {
  connection: "/store/supplier/connection/",
  categories: "/store/supplier/categories/",
  catalog: "/store/supplier/catalog/",
  cart: "/store/supplier/cart/",
  checkout: "/store/supplier/checkout/",
  orders: "/store/supplier/orders/",
  orderDetail: (id: string) => `/store/supplier/orders/${id}/`,
  deleteOrder: (id: string) => `/store/supplier/orders/${id}/delete/`,
  receive: (id: string) => `/store/supplier/orders/${id}/receive/`,
  payInitialize: (id: string) =>
    `/store/supplier/orders/${id}/payment/initialize/`,
  payVerify: (id: string) =>
    `/store/supplier/orders/${id}/payment/verify/`,
  publish: (id: string) => `/store/supplier/orders/${id}/publish/`,
};

/* ── Helpers ────────────────────────────────────────────────────────── */
/**
 * The supplier's WholesaleOrder UUID is always `order_number`.
 * Never rely on a local `id` — buyer app does not store orders.
 */
const orderRef = (order: SupplierOrder): string | null => {
  const ref =
    order.order_number ??
    order.supplier_order_id ??
    (order.supplier_response as any)?.order_number;
  return ref ? String(ref) : null;
};

const money = (value: unknown, currency = "ETB") =>
  `${currency} ${Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const dateText = (value?: string) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

const getError = (error: any): string => {
  const data = error?.response?.data;
  if (typeof data === "string") return data.slice(0, 300);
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
  if (["delivered", "approved", "paid", "succeeded", "confirmed"].includes(value))
    return "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:ring-emerald-800";
  if (["shipped", "processing", "partially_delivered"].includes(value))
    return "bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:ring-blue-800";
  if (["cancelled", "rejected", "failed", "suspended"].includes(value))
    return "bg-red-50 text-red-700 ring-red-200 dark:bg-red-900/30 dark:text-red-300 dark:ring-red-800";
  return "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:ring-amber-800";
};

function StatusBadge({ value }: { value?: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ${statusClass(
        value
      )}`}
    >
      {String(value || "unknown").replaceAll("_", " ")}
    </span>
  );
}

function EmptyState({
  icon: Icon = Package,
  title,
  description,
}: {
  icon?: any;
  title: string;
  description: string;
}) {
  return (
    <div className="flex w-full flex-col items-center justify-center py-16 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800">
        <Icon size={22} className="text-gray-400" />
      </div>
      <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">
        {title}
      </p>
      <p className="mt-1 max-w-sm text-xs text-gray-500">{description}</p>
    </div>
  );
}

function Message({
  message,
  onClose,
}: {
  message: MessageState;
  onClose: () => void;
}) {
  if (!message) return null;
  const styles =
    message.type === "success"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-900/20 dark:text-emerald-300"
      : message.type === "info"
      ? "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900 dark:bg-blue-900/20 dark:text-blue-300"
      : "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-900/20 dark:text-red-300";
  const Icon = message.type === "success" ? CheckCircle2 : AlertCircle;
  return (
    <div
      className={`mb-3 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs ${styles}`}
      role="alert"
    >
      <Icon size={15} className="mt-0.5 shrink-0" />
      <span className="flex-1 leading-relaxed break-words">{message.text}</span>
      <button
        type="button"
        onClick={onClose}
        className="rounded p-0.5 hover:bg-black/5 dark:hover:bg-white/5"
        aria-label="Dismiss"
      >
        <X size={14} />
      </button>
    </div>
  );
}

const canPay = (order: SupplierOrder) =>
  ["awaiting_payment", "pending", "pending_payment"].includes(
    String(order.status || "").toLowerCase()
  );

const canVerifyPayment = (order: SupplierOrder) => {
  const paymentStatus = String(order.payment_status || "").toLowerCase();
  return (
    ["pending", "processing"].includes(paymentStatus) &&
    !["paid", "confirmed"].includes(String(order.status || "").toLowerCase())
  );
};

const canReceive = (order: SupplierOrder) =>
  ["shipped", "partially_delivered", "delivered"].includes(
    String(order.status || "").toLowerCase()
  );

const canPublish = (order: SupplierOrder) =>
  ["shipped", "partially_delivered", "delivered"].includes(
    String(order.status || "").toLowerCase()
  );

/* ── Main component ─────────────────────────────────────────────────── */
export default function SupplierApi() {
  const [tab, setTab] = useState<"catalog" | "cart" | "orders" | "receiving">(
    "catalog"
  );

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

  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [message, setMessage] = useState<MessageState>(null);
  const [notes, setNotes] = useState("");

  const [ordersLoaded, setOrdersLoaded] = useState(false);
  const [cartLoaded, setCartLoaded] = useState(false);

  const showMessage = (type: MessagePayload["type"], text: string) =>
    setMessage({ type, text });

  /* ── Loaders ────────────────────────────────────────────────────── */
  const loadConnection = useCallback(async () => {
    try {
      const response = await api.get(ENDPOINTS.connection);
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
    setProducts(unwrapList(response.data));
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
  }, [loadConnection, loadCategories, loadCatalog]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    if (tab === "cart" && !cartLoaded) {
      loadCart()
        .catch(() => {})
        .finally(() => setCartLoaded(true));
    }
    if ((tab === "orders" || tab === "receiving") && !ordersLoaded) {
      loadOrders()
        .catch(() => {})
        .finally(() => setOrdersLoaded(true));
    }
  }, [tab, cartLoaded, ordersLoaded, loadCart, loadOrders]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const isReturn = params.get("payment_return");
    const supplierOrderNumber = params.get("order");
    if (!isReturn || !supplierOrderNumber) return;

    const match = orders.find((o) => orderRef(o) === supplierOrderNumber);
    if (match) void verifyPayment(match);
    window.history.replaceState({}, "", window.location.pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders.length]);

  const refreshCurrentTab = async () => {
    setLoading(true);
    try {
      if (tab === "catalog") await loadCatalog();
      if (tab === "cart") {
        await loadCart();
        setCartLoaded(true);
      }
      if (tab === "orders" || tab === "receiving") {
        await loadOrders();
        setOrdersLoaded(true);
      }
    } catch (error) {
      showMessage("error", getError(error));
    } finally {
      setLoading(false);
    }
  };

  /* ── Cart actions ───────────────────────────────────────────────── */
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
      setCartLoaded(true);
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

  /* ── Checkout → supplier order + Chapa ──────────────────────────── */
  const checkout = async () => {
    if (!cartItems.length) {
      showMessage("error", "Your supplier cart is empty.");
      return;
    }
    if (
      !window.confirm(
        "Submit this wholesale order and proceed to Chapa payment?"
      )
    )
      return;

    setActionLoading(true);
    setMessage(null);
    try {
      const orderResp = await api.post(ENDPOINTS.checkout, { notes });
      const order = orderResp.data as SupplierOrder;

      setOrdersLoaded(false);
      setCartLoaded(false);
      setNotes("");
      setTab("orders");

      const ref = orderRef(order);
      if (!ref) {
        showMessage(
          "error",
          "Supplier did not return order_number. Cannot start payment."
        );
        return;
      }

      const payResp = await api.post(ENDPOINTS.payInitialize(ref));
      const checkoutUrl = payResp.data?.checkout_url;
      if (!checkoutUrl) {
        showMessage(
          "error",
          "Order created, but the supplier did not return a Chapa checkout URL."
        );
        return;
      }

      window.location.href = checkoutUrl;
    } catch (error) {
      showMessage("error", getError(error));
    } finally {
      setActionLoading(false);
    }
  };

  /* ── Payment actions ────────────────────────────────────────────── */
  const payOrder = async (order: SupplierOrder) => {
    const ref = orderRef(order);
    if (!ref) {
      showMessage("error", "Supplier order_number missing.");
      return;
    }
    setActionLoading(true);
    setMessage(null);
    try {
      const resp = await api.post(ENDPOINTS.payInitialize(ref));
      const checkoutUrl = resp.data?.checkout_url;
      if (!checkoutUrl) {
        showMessage("error", "Supplier did not return a checkout URL.");
        return;
      }
      window.location.href = checkoutUrl;
    } catch (error) {
      showMessage("error", getError(error));
    } finally {
      setActionLoading(false);
    }
  };

  const verifyPayment = async (order: SupplierOrder) => {
    const ref = orderRef(order);
    if (!ref) return;
    setActionLoading(true);
    setMessage(null);
    try {
      const resp = await api.post(ENDPOINTS.payVerify(ref));
      const payment = resp.data?.payment || {};
      const transactionStatus = payment.transaction_status || "unknown";
      const paymentStatus = payment.payment_status;
      const orderStatus = payment.order_status;

      setOrders((prev) =>
        prev.map((o) =>
          orderRef(o) === ref
            ? {
                ...o,
                payment_status: paymentStatus ?? o.payment_status,
                status: orderStatus ?? o.status,
              }
            : o
        )
      );
      showMessage("success", `Payment verification: ${transactionStatus}`);
    } catch (error) {
      showMessage("error", getError(error));
    } finally {
      setActionLoading(false);
    }
  };

  /* ── Detail ─────────────────────────────────────────────────────── */
  const loadOrderDetail = async (
    order: SupplierOrder
  ): Promise<SupplierOrder> => {
    const ref = orderRef(order);
    if (!ref) throw new Error("Supplier order_number is missing.");
    const response = await api.get(ENDPOINTS.orderDetail(ref));
    return response.data as SupplierOrder;
  };

  const openOrder = async (order: SupplierOrder) => {
    setActionLoading(true);
    try {
      setSelectedOrder(await loadOrderDetail(order));
    } catch (error) {
      showMessage("error", getError(error));
    } finally {
      setActionLoading(false);
    }
  };

  /* ── Delete (supplier cancel only) ──────────────────────────────── */
  const deleteOrder = async (order: SupplierOrder) => {
    const ref = orderRef(order);
    if (!ref) {
      showMessage("error", "Supplier order_number missing.");
      return;
    }
    if (!window.confirm("Cancel this order on the supplier?")) return;

    setActionLoading(true);
    setMessage(null);
    try {
      await api.delete(ENDPOINTS.deleteOrder(ref));
      setOrders((prev) => prev.filter((o) => orderRef(o) !== ref));
      setSelectedOrder(null);
      showMessage("success", "Order cancelled on supplier.");
    } catch (error) {
      showMessage("error", getError(error));
    } finally {
      setActionLoading(false);
    }
  };

  /* ── Goods receiving ────────────────────────────────────────────── */
  const startReceiving = async (order: SupplierOrder) => {
    setActionLoading(true);
    setMessage(null);
    try {
      const fullOrder = await loadOrderDetail(order);
      const items = Array.isArray(fullOrder.items) ? fullOrder.items : [];
      if (!items.length) {
        showMessage("error", "This order has no items to receive.");
        return;
      }

      setReceiptRows(
        items.map((item) => ({
          supplier_product_id:
            Number(item.supplier_product_id ?? item.id ?? 0),
          product_name: item.product_name || "Product",
          sku: item.sku || "",
          ordered_quantity: Number(item.quantity || 0),
          previously_delivered: Number(item.delivered_quantity || 0),
          received_quantity: 0,
          damaged_quantity: 0,
        }))
      );

      setReceivingOrder(fullOrder);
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
          `${row.product_name}: received quantity exceeds remaining ordered quantity.`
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

    const ref = orderRef(receivingOrder);
    if (!ref) return;

    const payload = {
      items: receiptRows
        .filter((row) => row.received_quantity > 0)
        .map((row) => ({
          supplier_product_id: row.supplier_product_id,
          received_quantity: row.received_quantity,
          damaged_quantity: row.damaged_quantity,
        })),
    };

    if (!window.confirm("Confirm physical receipt of these goods?")) return;

    setActionLoading(true);
    setMessage(null);
    try {
      await api.post(ENDPOINTS.receive(ref), payload);
      setReceivingOrder(null);
      setReceiptRows([]);
      await loadOrders();
      showMessage(
        "success",
        "Goods receipt recorded. Accepted quantities were added to inventory."
      );
    } catch (error) {
      showMessage("error", getError(error));
    } finally {
      setActionLoading(false);
    }
  };

  /* ── Publish to storefront ──────────────────────────────────────── */
  const publishOrder = async (order: SupplierOrder) => {
    const ref = orderRef(order);
    if (!ref) return;
    if (
      !window.confirm(
        "Publish the shipped products from this order to your storefront?"
      )
    )
      return;
    setActionLoading(true);
    setMessage(null);
    try {
      const resp = await api.post(ENDPOINTS.publish(ref));
      const result = resp.data || {};
      setSelectedOrder(null);
      showMessage(
        "success",
        `Published ${result.published?.length || 0} product(s)` +
          (result.skipped?.length
            ? `, skipped ${result.skipped.length}.`
            : ".")
      );
    } catch (error) {
      showMessage("error", getError(error));
    } finally {
      setActionLoading(false);
    }
  };

  /* ── Derived values ─────────────────────────────────────────────── */
  const cartTotal = useMemo(
    () =>
      cartItems.reduce((sum, item) => {
        const price = Number(
          item.unit_price ||
            item.product?.wholesale_price ||
            item.wholesale_price ||
            0
        );
        return sum + price * Number(item.quantity || 0);
      }, 0),
    [cartItems]
  );

  const cartCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
    [cartItems]
  );

  const receivingQueue = useMemo(
    () => orders.filter(canReceive),
    [orders]
  );

  const navItems = [
    { id: "catalog" as const, label: "Catalog", icon: Package },
    { id: "cart" as const, label: "Cart", icon: ShoppingCart },
    { id: "orders" as const, label: "Orders", icon: ClipboardList },
    { id: "receiving" as const, label: "Receiving", icon: Truck },
  ];

  /* ── Render ─────────────────────────────────────────────────────── */
  return (
    <div className="flex h-[calc(100vh-64px)] w-full flex-col overflow-hidden bg-gray-50 dark:bg-gray-950">
      {/* Connected-supplier strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-white px-4 py-2.5 dark:border-gray-800 dark:bg-gray-900">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-100 dark:bg-blue-900/40">
            <Package size={14} className="text-blue-600 dark:text-blue-300" />
          </div>
          <span className="text-xs font-semibold text-gray-800 dark:text-gray-100">
            {connection?.supplier_name || connection?.name || "Supplier"}
          </span>
          <StatusBadge
            value={
              connection?.status ||
              (connection?.is_active ? "connected" : "not configured")
            }
          />
        </div>
        <button
          type="button"
          onClick={refreshCurrentTab}
          disabled={loading || actionLoading}
          className="flex items-center gap-1.5 rounded-lg border bg-white px-2.5 py-1.5 text-[11px] font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {/* Tabs */}
      <nav className="flex gap-1 overflow-x-auto border-b bg-white px-4 dark:border-gray-800 dark:bg-gray-900">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setSelectedOrder(null);
                setReceivingOrder(null);
              }}
              className={`relative flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-xs font-semibold transition ${
                active
                  ? "text-blue-600 dark:text-blue-400"
                  : "text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
              }`}
            >
              <Icon size={14} />
              {item.label}
              {item.id === "cart" && cartCount > 0 && (
                <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                  {cartCount}
                </span>
              )}
              {active && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 dark:bg-blue-400" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Body */}
      <main className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <Message message={message} onClose={() => setMessage(null)} />

        {loading ? (
          <div className="flex items-center justify-center py-16 text-xs text-gray-500">
            <RefreshCw size={15} className="mr-2 animate-spin" />
            Loading…
          </div>
        ) : (
          <>
            {/* CATALOG */}
            {tab === "catalog" && (
              <section className="w-full">
                <div className="mb-4 flex flex-wrap gap-2">
                  <div className="relative min-w-[200px] flex-1">
                    <Search
                      size={14}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                    />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") loadCatalog();
                      }}
                      placeholder="Search products or SKU…"
                      className="w-full rounded-lg border bg-white py-2 pl-9 pr-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-800 dark:bg-gray-900 dark:text-white"
                    />
                  </div>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-gray-800 dark:bg-gray-900 dark:text-white"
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
                    className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
                  >
                    Search
                  </button>
                </div>

                {products.length === 0 ? (
                  <EmptyState
                    title="No supplier products found"
                    description="No products are available yet. Try refreshing or adjusting the search."
                  />
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
                    {products.map((product) => {
                      const stock = Number(
                        product.available_stock ?? product.stock ?? -1
                      );
                      const isOutOfStock = stock === 0;
                      const isInactive =
                        product.status === "inactive" ||
                        product.is_published === false;
                      const disabled =
                        actionLoading || isInactive || isOutOfStock;

                      return (
                        <article
                          key={product.id}
                          className="group flex flex-col overflow-hidden rounded-xl border bg-white transition hover:shadow-md dark:border-gray-800 dark:bg-gray-900"
                        >
                          <div className="relative flex h-40 items-center justify-center bg-gray-50 dark:bg-gray-800">
                            {product.image || product.image_url ? (
                              <img
                                src={product.image || product.image_url}
                                alt={product.name || "Supplier product"}
                                className="h-full w-full object-contain transition group-hover:scale-105"
                              />
                            ) : (
                              <Package size={32} className="text-gray-300" />
                            )}
                            {isOutOfStock && (
                              <span className="absolute right-2 top-2 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                                Out of stock
                              </span>
                            )}
                          </div>
                          <div className="flex flex-1 flex-col p-3">
                            <h3 className="line-clamp-2 text-xs font-semibold text-gray-900 dark:text-white">
                              {product.name || product.product_name}
                            </h3>
                            <p className="mt-1 text-[10px] text-gray-500">
                              SKU:{" "}
                              {product.sku || product.supplier_sku || "—"}
                            </p>
                            <div className="mt-2 flex items-center justify-between">
                              <span className="text-xs font-bold text-blue-600 dark:text-blue-400">
                                {money(
                                  product.wholesale_price || product.price,
                                  product.currency || "ETB"
                                )}
                              </span>
                              <span className="text-[10px] text-gray-500">
                                Stock: {stock >= 0 ? stock : "—"}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[10px] text-gray-500">
                              Min. order:{" "}
                              {product.minimum_order_quantity || 1}
                            </p>
                            <button
                              type="button"
                              onClick={() => addToCart(product)}
                              disabled={disabled}
                              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 py-2 text-[11px] font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <Plus size={13} />
                              Add to cart
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* CART */}
            {tab === "cart" && (
              <section className="w-full">
                {cartItems.length === 0 ? (
                  <EmptyState
                    icon={ShoppingCart}
                    title="Your cart is empty"
                    description="Browse the supplier catalog and add products to get started."
                  />
                ) : (
                  <>
                    <div className="overflow-x-auto rounded-xl border bg-white dark:border-gray-800 dark:bg-gray-900">
                      <table className="w-full min-w-[700px] text-left text-xs">
                        <thead className="border-b bg-gray-50 text-[10px] uppercase tracking-wider text-gray-500 dark:border-gray-800 dark:bg-gray-800/40">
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
                              <tr
                                key={item.id}
                                className="hover:bg-gray-50 dark:hover:bg-gray-800/30"
                              >
                                <td className="p-3">
                                  <p className="font-semibold text-gray-800 dark:text-white">
                                    {product.name || item.product_name}
                                  </p>
                                  <p className="mt-0.5 text-[10px] text-gray-500">
                                    {product.sku || item.sku || ""}
                                  </p>
                                </td>
                                <td className="p-3 text-right text-gray-700 dark:text-gray-300">
                                  {money(price)}
                                </td>
                                <td className="p-3">
                                  <div className="flex items-center justify-center gap-1.5">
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
                                      className="rounded border p-1 transition hover:bg-gray-100 disabled:opacity-40 dark:border-gray-700 dark:hover:bg-gray-800"
                                      aria-label="Decrease quantity"
                                    >
                                      <Minus size={12} />
                                    </button>
                                    <span className="min-w-6 text-center font-semibold text-gray-800 dark:text-white">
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
                                      className="rounded border p-1 transition hover:bg-gray-100 disabled:opacity-40 dark:border-gray-700 dark:hover:bg-gray-800"
                                      aria-label="Increase quantity"
                                    >
                                      <Plus size={12} />
                                    </button>
                                  </div>
                                </td>
                                <td className="p-3 text-right font-semibold text-gray-900 dark:text-white">
                                  {money(price * Number(item.quantity || 0))}
                                </td>
                                <td className="p-3 text-right">
                                  <button
                                    type="button"
                                    disabled={actionLoading}
                                    onClick={() => removeCartItem(item)}
                                    className="rounded p-1 text-red-600 transition hover:bg-red-50 disabled:opacity-40 dark:hover:bg-red-900/20"
                                    aria-label="Remove item"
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

                    <div className="mt-4 grid gap-4 rounded-xl border bg-white p-4 dark:border-gray-800 dark:bg-gray-900 md:grid-cols-3">
                      <label className="text-xs font-medium text-gray-600 dark:text-gray-300 md:col-span-2">
                        Order notes
                        <textarea
                          rows={2}
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="Optional notes for the supplier…"
                          className="mt-1.5 w-full rounded-lg border bg-white p-2 text-sm outline-none focus:border-blue-500 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                        />
                      </label>
                      <div className="flex flex-col justify-between">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">
                            Estimated total
                          </p>
                          <p className="mt-1 text-xl font-bold text-gray-900 dark:text-white">
                            {money(cartTotal)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={checkout}
                          disabled={actionLoading || !cartItems.length}
                          className="mt-3 w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {actionLoading
                            ? "Processing…"
                            : "Place order & pay with Chapa"}
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </section>
            )}

            {/* ORDERS */}
            {tab === "orders" && (
              <section className="w-full">
                {orders.length === 0 ? (
                  <EmptyState
                    icon={ClipboardList}
                    title="No wholesale orders"
                    description="Orders you submit to the supplier will appear here."
                  />
                ) : (
                  <div className="space-y-3">
                    {orders.map((order, index) => (
                      <article
                        key={orderRef(order) ?? `order-${index}`}
                        className="rounded-xl border bg-white p-4 transition hover:shadow-sm dark:border-gray-800 dark:bg-gray-900"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-bold text-gray-900 dark:text-white">
                              {order.order_number ||
                                order.supplier_order_id ||
                                order.reference_number}
                            </p>
                            <p className="mt-0.5 text-[11px] text-gray-500">
                              Ordered {dateText(order.created_at)}
                            </p>
                          </div>
                          <StatusBadge value={order.status} />
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-3 text-xs md:grid-cols-4">
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">
                              Total
                            </p>
                            <p className="mt-0.5 font-semibold text-gray-900 dark:text-white">
                              {money(
                                order.total || order.total_amount,
                                order.currency || "ETB"
                              )}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">
                              Payment
                            </p>
                            <p className="mt-0.5 font-semibold capitalize text-gray-900 dark:text-white">
                              {String(order.payment_status || "—")}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">
                              Tracking
                            </p>
                            <p className="mt-0.5 font-semibold text-gray-900 dark:text-white">
                              {order.tracking_number || "Not assigned"}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">
                              Items
                            </p>
                            <p className="mt-0.5 font-semibold text-gray-900 dark:text-white">
                              {order.items?.length || 0}
                            </p>
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap gap-2 border-t pt-3 dark:border-gray-800">
                          <button
                            type="button"
                            disabled={actionLoading}
                            onClick={() => openOrder(order)}
                            className="rounded-lg border px-3 py-1.5 text-[11px] font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                          >
                            View details
                          </button>

                          {canPay(order) && (
                            <button
                              type="button"
                              disabled={actionLoading}
                              onClick={() => payOrder(order)}
                              className="rounded-lg bg-blue-600 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
                            >
                              Pay with Chapa
                            </button>
                          )}

                          {canVerifyPayment(order) && (
                            <button
                              type="button"
                              disabled={actionLoading}
                              onClick={() => verifyPayment(order)}
                              className="rounded-lg border px-3 py-1.5 text-[11px] font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                            >
                              Verify payment
                            </button>
                          )}

                          {canReceive(order) && (
                            <button
                              type="button"
                              disabled={actionLoading}
                              onClick={() => startReceiving(order)}
                              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                            >
                              Record received goods
                            </button>
                          )}

                          {canPublish(order) && (
                            <button
                              type="button"
                              disabled={actionLoading}
                              onClick={() => publishOrder(order)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-purple-700 disabled:opacity-50"
                            >
                              <Upload size={12} />
                              Publish to store
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* RECEIVING */}
            {tab === "receiving" && (
              <section className="w-full">
                {receivingOrder ? (
                  <div className="rounded-xl border bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
                    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <button
                          type="button"
                          onClick={() => setReceivingOrder(null)}
                          className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
                        >
                          <ArrowLeft size={13} /> Back
                        </button>
                        <p className="text-sm font-bold text-gray-900 dark:text-white">
                          Record physical receipt
                        </p>
                        <p className="mt-0.5 text-[11px] text-gray-500">
                          Order {orderRef(receivingOrder)}
                        </p>
                      </div>
                      <StatusBadge value={receivingOrder.status} />
                    </div>

                    <div className="space-y-3">
                      {receiptRows.map((row, index) => {
                        const remaining =
                          row.ordered_quantity - row.previously_delivered;
                        const accepted = Math.max(
                          0,
                          row.received_quantity - row.damaged_quantity
                        );
                        return (
                          <div
                            key={row.supplier_product_id}
                            className="rounded-xl border p-3 dark:border-gray-700"
                          >
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <p className="text-xs font-semibold text-gray-900 dark:text-white">
                                  {row.product_name}
                                </p>
                                <p className="text-[10px] text-gray-500">
                                  SKU: {row.sku || "—"}
                                </p>
                              </div>
                              <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                                Remaining: {remaining}
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                              <label className="text-[11px] font-medium text-gray-600 dark:text-gray-300">
                                Received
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
                                  className="mt-1 w-full rounded-lg border bg-white px-2.5 py-1.5 text-sm text-gray-900 outline-none focus:border-blue-500 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                                />
                              </label>
                              <label className="text-[11px] font-medium text-gray-600 dark:text-gray-300">
                                Damaged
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
                                  className="mt-1 w-full rounded-lg border bg-white px-2.5 py-1.5 text-sm text-gray-900 outline-none focus:border-blue-500 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                                />
                              </label>
                              <div className="flex flex-col justify-center rounded-lg bg-emerald-50 p-2 dark:bg-emerald-900/20">
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">
                                  Accepted
                                </span>
                                <span className="text-base font-bold text-emerald-700 dark:text-emerald-300">
                                  {accepted}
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
                      className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CheckCircle2 size={15} />
                      {actionLoading
                        ? "Recording…"
                        : "Confirm physical receipt"}
                    </button>
                  </div>
                ) : receivingQueue.length === 0 ? (
                  <EmptyState
                    icon={Truck}
                    title="No orders awaiting receiving"
                    description="Shipped orders will appear here when they are ready for physical receipt."
                  />
                ) : (
                  <div className="space-y-2">
                    {receivingQueue.map((order, index) => (
                      <div
                        key={orderRef(order) ?? `recv-${index}`}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-3 dark:border-gray-800 dark:bg-gray-900"
                      >
                        <div>
                          <p className="text-xs font-semibold text-gray-900 dark:text-white">
                            {order.order_number ||
                              order.supplier_order_id ||
                              order.reference_number}
                          </p>
                          <p className="mt-0.5 text-[10px] text-gray-500">
                            {dateText(order.created_at)}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={() => startReceiving(order)}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                        >
                          Record receipt
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>

      {/* Order detail modal */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
          onClick={() => setSelectedOrder(null)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-white shadow-xl dark:bg-gray-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b p-4 dark:border-gray-800">
              <div>
                <p className="font-bold text-gray-900 dark:text-white">
                  Order details
                </p>
                <p className="mt-0.5 text-[11px] text-gray-500">
                  {selectedOrder.order_number ||
                    selectedOrder.supplier_order_id ||
                    selectedOrder.reference_number}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="rounded p-1 transition hover:bg-gray-100 dark:hover:bg-gray-800"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <StatusBadge value={selectedOrder.status} />
                <span className="text-sm font-bold text-gray-900 dark:text-white">
                  {money(
                    selectedOrder.total || selectedOrder.total_amount,
                    selectedOrder.currency || "ETB"
                  )}
                </span>
              </div>

              <div className="space-y-2">
                {(Array.isArray(selectedOrder.items)
                  ? selectedOrder.items
                  : []
                ).map((item, index) => (
                  <div
                    key={item.id || `item-${index}`}
                    className="flex items-center justify-between gap-3 rounded-lg border p-3 text-xs dark:border-gray-700"
                  >
                    <div>
                      <p className="font-semibold text-gray-900 dark:text-white">
                        {item.product_name}
                      </p>
                      <p className="mt-0.5 text-gray-500">
                        SKU: {item.sku || "—"} · Qty: {item.quantity}
                      </p>
                      <p className="text-gray-500">
                        Delivered: {item.delivered_quantity || 0}
                      </p>
                    </div>
                    <p className="font-semibold text-gray-900 dark:text-white">
                      {money(item.line_total || item.total)}
                    </p>
                  </div>
                ))}
              </div>

              <div className="flex flex-col gap-2">
                {canPay(selectedOrder) && (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => payOrder(selectedOrder)}
                    className="w-full rounded-lg bg-blue-600 py-2.5 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
                  >
                    Pay with Chapa
                  </button>
                )}
                {canVerifyPayment(selectedOrder) && (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => verifyPayment(selectedOrder)}
                    className="w-full rounded-lg border py-2.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                  >
                    Verify payment
                  </button>
                )}
                {canReceive(selectedOrder) && (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => startReceiving(selectedOrder)}
                    className="w-full rounded-lg bg-emerald-600 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Record physical receipt
                  </button>
                )}
                {canPublish(selectedOrder) && (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => publishOrder(selectedOrder)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-purple-600 py-2.5 text-xs font-semibold text-white transition hover:bg-purple-700 disabled:opacity-50"
                  >
                    <Upload size={13} />
                    Publish to store
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}