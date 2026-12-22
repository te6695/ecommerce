import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import api from "../../api/axios";
import {
  Users, Package, CircleDollarSign, Download,
  Clock, AlertTriangle, TrendingUp, Tag, Truck
} from "lucide-react";
import {
  PieChart, Pie, Cell, Legend, Tooltip, ResponsiveContainer
} from "recharts";

type Transaction = {
  id: string;
  user_email: string;
  date: string;
  amount: number;
  status: string;
};

type PeriodBlock = {
  orders: number;
  goods_revenue: number;
  transport_fee: number;
  total_revenue: number;
};

type ReportData = {
  users?: number;
  new_customers_30d?: number;
  products?: number;
  categories?: number;
  lowStock?: number;
  outOfStock?: number;
  appeals?: number;
  blocked_customers?: number;
  orders?: {
    total: number; pending: number; paid: number; processing: number;
    shipped: number; delivered: number; canceled: number;
  };
  returns?: { total: number; pending: number; reason_damaged: number; reason_wrong: number; };
  revenue?: number;
  transport_fee_total?: number;
  revenue_breakdown?: {
    regular_sales: number;
    discount_sales: number;
    items_sold_on_discount: {
      product_name: string; quantity: number; price_sold: number; total: number;
    }[];
  };
  avgOrderValue?: number;
  recentTransactions: Transaction[];
  categoryMix?: { name: string; revenue: number; sold: number }[];
  sales_reports?: { daily: PeriodBlock; weekly: PeriodBlock; monthly: PeriodBlock; };
  registration_rates?: { daily: number; weekly: number; monthly: number; total: number; };
  order_table?: any[];
  product_table?: any[];
  customer_table?: any[];
};

const COLORS = ["#088F61", "#3b82f6", "#f59e0b", "#ef4444", "#8b5cf6"];

// ------------------------------------------------------------------
// Download helper: HTML-table based .xls (opens in Excel)
// ------------------------------------------------------------------
function downloadExcel(filename: string, rows: (string | number)[][]) {
  let html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="UTF-8"></head><body><table border="1">`;
  rows.forEach((row) => {
    html += `<tr>${row.map((cell) => `<td>${cell ?? ""}</td>`).join("")}</tr>`;
  });
  html += `</table></body></html>`;

  const blob = new Blob([html], { type: "application/vnd.ms-excel" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${filename}.xls`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// ------------------------------------------------------------------
// Download helper: CSV
// ------------------------------------------------------------------
function downloadCSV(filename: string, rows: (string | number)[][]) {
  const csvContent =
    "data:text/csv;charset=utf-8," +
    rows.map((e) => e.map((cell) => `"${cell ?? ""}"`).join(",")).join("\n");

  const link = document.createElement("a");
  link.setAttribute("href", encodeURI(csvContent));
  link.setAttribute("download", `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// ------------------------------------------------------------------
// Reusable download buttons
// ------------------------------------------------------------------
function DownloadButtons({
  filename,
  rows,
}: {
  filename: string;
  rows: (string | number)[][];
}) {
  return (
    <div className="flex items-center gap-2 print:hidden">
      <button
        onClick={() => downloadExcel(filename, rows)}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#088F61] text-white text-xs font-medium hover:bg-[#066f4b]"
      >
        <Download size={13} /> Excel
      </button>
      <button
        onClick={() => downloadCSV(filename, rows)}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-gray-300 dark:border-gray-700 text-xs font-medium hover:bg-gray-100 dark:hover:bg-gray-800"
      >
        <Download size={13} /> CSV
      </button>
    </div>
  );
}

// ------------------------------------------------------------------
// Daily / Weekly / Monthly segmented switch
// ------------------------------------------------------------------
type Period = "daily" | "weekly" | "monthly";

function PeriodSwitch({
  value,
  onChange,
}: {
  value: Period;
  onChange: (p: Period) => void;
}) {
  return (
    <div className="flex items-center gap-1 bg-gray-100 dark:bg-gray-800 rounded-lg p-1 print:hidden">
      {(["daily", "weekly", "monthly"] as Period[]).map((p) => (
        <button
          key={p}
          onClick={() => onChange(p)}
          className={`px-3 py-1 rounded-md text-xs font-medium capitalize transition ${
            value === p
              ? "bg-white dark:bg-gray-700 text-[#088F61] shadow-sm"
              : "text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
          }`}
        >
          {p}
        </button>
      ))}
    </div>
  );
}

export default function ViewReports() {
  const { user } = useAuth();

  const perms = user?.effective_permissions || [];
  const isAdmin = perms.includes("*") || user?.is_superuser;

  const showProducts =
    isAdmin || perms.includes("manage_products") || perms.includes("manage_inventory");
  const showOrders = isAdmin || perms.includes("manage_orders");
  const showUsers =
    isAdmin || perms.includes("manage_users") || perms.includes("block_customer");

  const [activeTab, setActiveTab] = useState<
    "overview" | "inventory" | "orders" | "admin"
  >("overview");

  // Switchable periods
  const [salesPeriod, setSalesPeriod] = useState<Period>("daily");
  const [regPeriod, setRegPeriod] = useState<Period>("daily");

  const [data, setData] = useState<ReportData>({
    recentTransactions: [],
    categoryMix: [],
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        if (showProducts || showOrders || showUsers) {
          const { data } = await api.get("/store/dashboard/stats/");
          setData({
            users: data.users,
            new_customers_30d: data.new_customers_30d,
            products: data.products,
            categories: data.categories,
            lowStock: data.low_stock,
            outOfStock: data.out_of_stock,
            appeals: data.appeals,
            orders: data.orders,
            returns: data.returns,
            revenue: data.revenue,
            transport_fee_total: data.transport_fee_total,
            revenue_breakdown: data.revenue_breakdown,
            avgOrderValue: data.avg_order_value,
            recentTransactions: data.recent_transactions || [],
            categoryMix: data.category_mix || [],
            blocked_customers: data.blocked_customers,
            sales_reports: data.sales_reports,
            registration_rates: data.registration_rates,
            order_table: data.order_table || [],
            product_table: data.product_table || [],
            customer_table: data.customer_table || [],
          });
        }
      } catch (error) {
        console.error("Failed to load reports", error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [showProducts, showOrders, showUsers]);

  // ------------------------------------------------------------------
  // Row builders for each downloadable section
  // ------------------------------------------------------------------
  const salesReportRows = (period: Period): (string | number)[][] => {
    const p = data.sales_reports?.[period];
    if (!p) return [];
    return [
      ["SALES REPORT", period.toUpperCase()],
      ["Generated By", user?.email || ""],
      ["Date", new Date().toLocaleDateString()],
      [],
      ["Orders", "Goods Revenue", "Transport Fee", "Total Revenue"],
      [p.orders, p.goods_revenue, p.transport_fee, p.total_revenue],
    ];
  };

  const financialRows = (): (string | number)[][] => [
    ["FINANCIALS"],
    ["Metric", "ETB"],
    ["Total Revenue", data.revenue ?? 0],
    ["Transport Fee Total", data.transport_fee_total ?? 0],
    ["Regular Sales", data.revenue_breakdown?.regular_sales ?? 0],
    ["Promo Sales", data.revenue_breakdown?.discount_sales ?? 0],
    ["Avg Order Value", data.avgOrderValue ?? 0],
  ];

  const pipelineRows = (): (string | number)[][] => [
    ["ORDER PIPELINE"],
    ["Metric", "Count"],
    ["Total Orders", data.orders?.total ?? 0],
    ["Pending", data.orders?.pending ?? 0],
    ["Paid", data.orders?.paid ?? 0],
    ["Processing", data.orders?.processing ?? 0],
    ["Shipped", data.orders?.shipped ?? 0],
    ["Delivered", data.orders?.delivered ?? 0],
    ["Canceled", data.orders?.canceled ?? 0],
  ];

  const orderTableRows = (): (string | number)[][] => [
    ["ALL ORDERS (DETAIL)"],
    ["ID", "Customer", "Full Name", "Phone", "Status", "Total", "Transport Fee", "Zone", "Items", "Created", "Paid At"],
    ...(data.order_table || []).map((o) => [
      o.id, o.user_email, o.full_name, o.phone, o.status,
      o.total_amount, o.delivery_fee, o.delivery_zone,
      o.items_count, o.created_at || "", o.paid_at || "",
    ]),
  ];

  const productTableRows = (): (string | number)[][] => [
    ["ALL PRODUCTS (DETAIL)"],
    ["ID", "Name", "Category", "Price", "Discount Price", "Stock", "Image Stock", "Active", "Created"],
    ...(data.product_table || []).map((p) => [
      p.id, p.name, p.category, p.price,
      p.discount_price ?? "", p.stock, p.image_stock,
      p.is_active ? "Yes" : "No", p.created_at || "",
    ]),
  ];

  const customerTableRows = (): (string | number)[][] => [
    ["ALL CUSTOMERS (DETAIL)"],
    ["ID", "Email", "Full Name", "Phone", "Active", "Blocked", "Joined"],
    ...(data.customer_table || []).map((c) => [
      c.id, c.email, c.full_name, c.phone,
      c.is_active ? "Yes" : "No", c.is_blocked ? "Yes" : "No",
      c.date_joined || "",
    ]),
  ];

  const registrationRows = (period: Period): (string | number)[][] => [
    ["CUSTOMER REGISTRATION RATE", period.toUpperCase()],
    ["Generated By", user?.email || ""],
    ["Date", new Date().toLocaleDateString()],
    [],
    ["New Customers", data.registration_rates?.[period] ?? 0],
    ["Total Customers", data.registration_rates?.total ?? data.users ?? 0],
  ];

  if (loading) {
    return (
      <div className="flex h-[80vh] items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#088F61]"></div>
      </div>
    );
  }

  return (
    <div className="print-only p-4 sm:p-6 max-w-7xl mx-auto space-y-6 bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100">
      {/* PRINT HEADER */}
      <div className="hidden print:block mb-6 border-b pb-4 border-gray-300">
        <h1 className="text-3xl font-bold text-black">Business Report</h1>
        <p className="text-sm text-gray-600 mt-1">
          Generated on {new Date().toLocaleDateString()} by {user?.email} ({user?.role})
        </p>
      </div>

      {/* SCREEN HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h3 className="text-2xl font-bold">Reports & Analytics</h3>
          <p className="text-sm text-gray-500">Role-based business intelligence.</p>
        </div>
      </div>

      {/* TABS */}
      <div className="flex gap-2 border-b border-gray-200 dark:border-gray-800 print:hidden">
        {[
          { key: "overview", label: "Overview" },
          ...(showProducts ? [{ key: "inventory", label: "Inventory" }] : []),
          ...(showOrders ? [{ key: "orders", label: "Orders" }] : []),
          ...(showUsers ? [{ key: "admin", label: "Customers" }] : []),
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key as any)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${
              activeTab === tab.key
                ? "border-[#088F61] text-[#088F61]"
                : "border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ================= OVERVIEW ================= */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          {/* KPI cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {showOrders && (
              <>
                <StatCard icon={<CircleDollarSign size={18} />} label="Total Revenue" value={`${(data.revenue ?? 0).toFixed(2)} ETB`} />
                <StatCard icon={<Truck size={18} />} label="Transport Fees" value={`${(data.transport_fee_total ?? 0).toFixed(2)} ETB`} />
                <StatCard icon={<TrendingUp size={18} />} label="Avg Order Value" value={`${(data.avgOrderValue ?? 0).toFixed(2)} ETB`} />
                <StatCard icon={<Clock size={18} />} label="Total Orders" value={data.orders?.total ?? 0} />
              </>
            )}
            {showProducts && (
              <>
                <StatCard icon={<Package size={18} />} label="Products" value={data.products ?? 0} />
                <StatCard icon={<AlertTriangle size={18} />} label="Low Stock" value={data.lowStock ?? 0} />
                <StatCard icon={<AlertTriangle size={18} />} label="Out of Stock" value={data.outOfStock ?? 0} />
              </>
            )}
            {showUsers && (
              <>
                <StatCard icon={<Users size={18} />} label="Customers" value={data.registration_rates?.total ?? data.users ?? 0} />
                <StatCard icon={<Users size={18} />} label="New (30d)" value={data.new_customers_30d ?? 0} />
              </>
            )}
          </div>

          {/* Sales report with switchable period + its own download */}
          {showOrders && data.sales_reports && (
            <Section
              title="Sales Report"
              icon={<Tag size={16} />}
              right={
                <div className="flex items-center gap-2">
                  <PeriodSwitch value={salesPeriod} onChange={setSalesPeriod} />
                  <DownloadButtons
                    filename={`sales_${salesPeriod}_${new Date().toISOString().split("T")[0]}`}
                    rows={salesReportRows(salesPeriod)}
                  />
                </div>
              }
            >
              <SalesPeriodView p={data.sales_reports[salesPeriod]} period={salesPeriod} />
            </Section>
          )}

          {/* Financials with own download */}
          {showOrders && data.revenue_breakdown && (
            <Section
              title="Financials"
              icon={<CircleDollarSign size={16} />}
              right={
                <DownloadButtons
                  filename={`financials_${new Date().toISOString().split("T")[0]}`}
                  rows={financialRows()}
                />
              }
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2 text-sm">
                  <Row label="Regular Sales" value={`${data.revenue_breakdown.regular_sales.toFixed(2)} ETB`} />
                  <Row label="Promo Sales" value={`${data.revenue_breakdown.discount_sales.toFixed(2)} ETB`} />
                  <Row label="Transport Fees" value={`${(data.transport_fee_total ?? 0).toFixed(2)} ETB`} />
                  <Row label="Total Revenue" value={`${(data.revenue ?? 0).toFixed(2)} ETB`} />
                </div>
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={[
                          { name: "Regular", value: data.revenue_breakdown.regular_sales },
                          { name: "Promo", value: data.revenue_breakdown.discount_sales },
                        ]}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={40}
                        outerRadius={70}
                      >
                        {COLORS.slice(0, 2).map((c, i) => (
                          <Cell key={i} fill={c} />
                        ))}
                      </Pie>
                      <Legend />
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </Section>
          )}

          {/* Pipeline with own download */}
          {showOrders && data.orders && (
            <Section
              title="Order Pipeline"
              icon={<Clock size={16} />}
              right={
                <DownloadButtons
                  filename={`order_pipeline_${new Date().toISOString().split("T")[0]}`}
                  rows={pipelineRows()}
                />
              }
            >
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                <Row label="Total" value={data.orders.total.toString()} />
                <Row label="Pending" value={data.orders.pending.toString()} />
                <Row label="Paid" value={data.orders.paid.toString()} />
                <Row label="Processing" value={data.orders.processing.toString()} />
                <Row label="Shipped" value={data.orders.shipped.toString()} />
                <Row label="Delivered" value={data.orders.delivered.toString()} />
                <Row label="Canceled" value={data.orders.canceled.toString()} />
              </div>
            </Section>
          )}

          {/* Recent transactions with own download */}
          {showOrders && data.recentTransactions.length > 0 && (
            <Section
              title="Recent Transactions"
              icon={<TrendingUp size={16} />}
              right={
                <DownloadButtons
                  filename={`recent_transactions_${new Date().toISOString().split("T")[0]}`}
                  rows={[
                    ["ID", "Customer", "Date", "Amount", "Status"],
                    ...data.recentTransactions.map((t) => [
                      t.id, t.user_email, new Date(t.date).toLocaleDateString(), t.amount, t.status,
                    ]),
                  ]}
                />
              }
            >
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-gray-500 border-b">
                      <th className="py-2">ID</th>
                      <th className="py-2">Customer</th>
                      <th className="py-2">Date</th>
                      <th className="py-2">Amount</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentTransactions.map((t) => (
                      <tr key={t.id} className="border-b last:border-0">
                        <td className="py-2 font-mono text-xs">{t.id.slice(0, 8)}</td>
                        <td className="py-2">{t.user_email}</td>
                        <td className="py-2">{new Date(t.date).toLocaleDateString()}</td>
                        <td className="py-2">{t.amount.toFixed(2)} ETB</td>
                        <td className="py-2">{t.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>
          )}
        </div>
      )}

      {/* ================= INVENTORY ================= */}
      {activeTab === "inventory" && showProducts && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard icon={<Package size={18} />} label="Products" value={data.products ?? 0} />
            <StatCard icon={<Package size={18} />} label="Categories" value={data.categories ?? 0} />
            <StatCard icon={<AlertTriangle size={18} />} label="Low Stock" value={data.lowStock ?? 0} />
            <StatCard icon={<AlertTriangle size={18} />} label="Out of Stock" value={data.outOfStock ?? 0} />
          </div>

          <Section
            title="All Products"
            icon={<Package size={16} />}
            right={
              <DownloadButtons
                filename={`products_${new Date().toISOString().split("T")[0]}`}
                rows={productTableRows()}
              />
            }
          >
            <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-white dark:bg-gray-900">
                  <tr className="text-left text-gray-500 border-b">
                    <th className="py-2">Name</th>
                    <th className="py-2">Category</th>
                    <th className="py-2">Price</th>
                    <th className="py-2">Discount</th>
                    <th className="py-2">Stock</th>
                    <th className="py-2">Image Stock</th>
                    <th className="py-2">Active</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.product_table || []).map((p) => (
                    <tr key={p.id} className="border-b last:border-0">
                      <td className="py-2 font-medium">{p.name}</td>
                      <td className="py-2">{p.category}</td>
                      <td className="py-2">{p.price.toFixed(2)}</td>
                      <td className="py-2">{p.discount_price != null ? p.discount_price.toFixed(2) : "—"}</td>
                      <td className="py-2">{p.stock}</td>
                      <td className="py-2">{p.image_stock}</td>
                      <td className="py-2">{p.is_active ? "Yes" : "No"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </div>
      )}

      {/* ================= ORDERS ================= */}
      {activeTab === "orders" && showOrders && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard icon={<Clock size={18} />} label="Total Orders" value={data.orders?.total ?? 0} />
            <StatCard icon={<Clock size={18} />} label="Pending" value={data.orders?.pending ?? 0} />
            <StatCard icon={<TrendingUp size={18} />} label="Delivered" value={data.orders?.delivered ?? 0} />
            <StatCard icon={<Truck size={18} />} label="Transport Fees" value={`${(data.transport_fee_total ?? 0).toFixed(2)} ETB`} />
          </div>

          <Section
            title="All Orders (Detail)"
            icon={<Clock size={16} />}
            right={
              <DownloadButtons
                filename={`orders_${new Date().toISOString().split("T")[0]}`}
                rows={orderTableRows()}
              />
            }
          >
            <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-white dark:bg-gray-900">
                  <tr className="text-left text-gray-500 border-b">
                    <th className="py-2">ID</th>
                    <th className="py-2">Customer</th>
                    <th className="py-2">Full Name</th>
                    <th className="py-2">Status</th>
                    <th className="py-2">Total</th>
                    <th className="py-2">Transport</th>
                    <th className="py-2">Zone</th>
                    <th className="py-2">Items</th>
                    <th className="py-2">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.order_table || []).map((o) => (
                    <tr key={o.id} className="border-b last:border-0">
                      <td className="py-2 font-mono text-xs">{o.id.slice(0, 8)}</td>
                      <td className="py-2">{o.user_email}</td>
                      <td className="py-2">{o.full_name}</td>
                      <td className="py-2">{o.status}</td>
                      <td className="py-2">{o.total_amount.toFixed(2)}</td>
                      <td className="py-2">{o.delivery_fee.toFixed(2)}</td>
                      <td className="py-2">{o.delivery_zone}</td>
                      <td className="py-2">{o.items_count}</td>
                      <td className="py-2">{o.created_at ? new Date(o.created_at).toLocaleDateString() : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </div>
      )}

      {/* ================= ADMIN / CUSTOMERS ================= */}
      {activeTab === "admin" && showUsers && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard icon={<Users size={18} />} label="Total Customers" value={data.registration_rates?.total ?? data.users ?? 0} />
            <StatCard icon={<Users size={18} />} label="New Today" value={data.registration_rates?.daily ?? 0} />
            <StatCard icon={<Users size={18} />} label="New This Week" value={data.registration_rates?.weekly ?? 0} />
            <StatCard icon={<Users size={18} />} label="New This Month" value={data.registration_rates?.monthly ?? 0} />
          </div>

          <Section
            title="Customer Registration Rate"
            icon={<Users size={16} />}
            right={
              <div className="flex items-center gap-2">
                <PeriodSwitch value={regPeriod} onChange={setRegPeriod} />
                <DownloadButtons
                  filename={`registrations_${regPeriod}_${new Date().toISOString().split("T")[0]}`}
                  rows={registrationRows(regPeriod)}
                />
              </div>
            }
          >
            <div className="flex items-center gap-3 text-sm">
              <span className="capitalize font-medium">{regPeriod}</span>
              <span className="text-2xl font-bold text-[#088F61]">
                {data.registration_rates?.[regPeriod] ?? 0}
              </span>
              <span className="text-gray-500">new customers</span>
            </div>
          </Section>

          <Section
            title="All Customers"
            icon={<Users size={16} />}
            right={
              <DownloadButtons
                filename={`customers_${new Date().toISOString().split("T")[0]}`}
                rows={customerTableRows()}
              />
            }
          >
            <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-white dark:bg-gray-900">
                  <tr className="text-left text-gray-500 border-b">
                    <th className="py-2">Email</th>
                    <th className="py-2">Full Name</th>
                    <th className="py-2">Phone</th>
                    <th className="py-2">Active</th>
                    <th className="py-2">Blocked</th>
                    <th className="py-2">Joined</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.customer_table || []).map((c) => (
                    <tr key={c.id} className="border-b last:border-0">
                      <td className="py-2">{c.email}</td>
                      <td className="py-2">{c.full_name}</td>
                      <td className="py-2">{c.phone}</td>
                      <td className="py-2">{c.is_active ? "Yes" : "No"}</td>
                      <td className="py-2">{c.is_blocked ? "Yes" : "No"}</td>
                      <td className="py-2">{c.date_joined ? new Date(c.date_joined).toLocaleDateString() : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------
// Presentational helpers
// ------------------------------------------------------------------
function StatCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
}) {
  return (
    <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 flex items-center gap-3">
      <div className="p-2 rounded-lg bg-[#088F61]/10 text-[#088F61]">{icon}</div>
      <div>
        <p className="text-xs text-gray-500">{label}</p>
        <p className="text-lg font-bold">{value}</p>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between border-b py-1 last:border-0">
      <span className="text-gray-500">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}

function Section({
  title,
  icon,
  right,
  children,
}: {
  title: string;
  icon?: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h4 className="font-semibold flex items-center gap-2">
          {icon} {title}
        </h4>
        {right}
      </div>
      {children}
    </div>
  );
}

function SalesPeriodView({ p, period }: { p: PeriodBlock; period: Period }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
      <div className="rounded-lg bg-gray-50 dark:bg-gray-800 p-3">
        <p className="text-xs text-gray-500 capitalize">{period} Orders</p>
        <p className="text-lg font-bold">{p.orders}</p>
      </div>
      <div className="rounded-lg bg-gray-50 dark:bg-gray-800 p-3">
        <p className="text-xs text-gray-500">Goods Revenue</p>
        <p className="text-lg font-bold">{p.goods_revenue.toFixed(2)} ETB</p>
      </div>
      <div className="rounded-lg bg-gray-50 dark:bg-gray-800 p-3">
        <p className="text-xs text-gray-500">Transport Fee</p>
        <p className="text-lg font-bold">{p.transport_fee.toFixed(2)} ETB</p>
      </div>
      <div className="rounded-lg bg-gray-50 dark:bg-gray-800 p-3">
        <p className="text-xs text-gray-500">Total Revenue</p>
        <p className="text-lg font-bold text-[#088F61]">
          {p.total_revenue.toFixed(2)} ETB
        </p>
      </div>
    </div>
  );
}