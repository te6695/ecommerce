import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import api from "../../api/axios";
import {
  Users, Package, ShoppingCart, CircleDollarSign, TrendingUp,
  Download, FileText, ArrowUpRight, ArrowDownRight, Clock, AlertTriangle, Bell
} from "lucide-react";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend
} from "recharts";

// --- Types ---
type Transaction = {
  id: string;
  user_email: string;
  full_name: string;
  date: string;
  product_name: string;
  category: string;
  quantity: number;
  amount: number;
  status: string;
};

type ReportData = {
  users: number;
  products: number;
  categories: number;
  orders: { total: number; pending: number; paid: number; delivered: number; };
  revenue: number;
  lowStock: number;
  appeals: number;
  recentTransactions: Transaction[];
};

const COLORS = ["#088F61", "#3b82f6", "#f59e0b", "#ef4444", "#8b5cf6"];

export default function ViewReports() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const isStoreManager = user?.role === "store_manager";
  const isOrderManager = user?.role === "order_manager";

  const [data, setData] = useState<ReportData>({
    users: 0, products: 0, categories: 0,
    orders: { total: 0, pending: 0, paid: 0, delivered: 0 },
    revenue: 0, lowStock: 0, appeals: 0, recentTransactions: [],
  });
  const [loading, setLoading] = useState(true);
  const [dateRange, setDateRange] = useState("30");

  // --- Fetch Data ---
  useEffect(() => {
    let isMounted = true;
    const fetchData = async () => {
      setLoading(true);
      const newData = { ...data };

      try {
        if (isAdmin || isStoreManager) {
          const [prodRes, catRes, invRes] = await Promise.all([
            api.get("/store/products/", { params: { page_size: 1 } }),
            api.get("/store/categories/"),
            api.get("/store/inventory/", { params: { low_only: true } }),
          ]);
          if (isMounted) {
            newData.products = prodRes.data.count;
            newData.categories = catRes.data.length;
            newData.lowStock = invRes.data.length;
          }
        }

        if (isAdmin || isOrderManager) {
          const [ordersRes] = await Promise.all([
            api.get("/store/manage/orders/", { params: { status: "all" } }),
          ]);
          
          if (isMounted) {
            const orders = ordersRes.data;
            newData.orders = {
              total: orders.length,
              pending: orders.filter((o: any) => o.status === "pending").length,
              paid: orders.filter((o: any) => o.status === "paid").length,
              delivered: orders.filter((o: any) => o.status === "delivered").length,
            };
            newData.revenue = orders
              .filter((o: any) => o.status !== "canceled" && o.status !== "pending")
              .reduce((sum: number, o: any) => sum + parseFloat(o.total_amount), 0);
            
            // Flatten transactions for export
            const txs: Transaction[] = [];
            orders.forEach((order: any) => {
              order.items.forEach((item: any) => {
                txs.push({
                  id: order.id.slice(0, 8).toUpperCase(),
                  user_email: order.user_email,
                  full_name: order.full_name,
                  date: new Date(order.created_at).toLocaleDateString(),
                  product_name: item.product_name,
                  category: "N/A", // Update if your serializer provides category name
                  quantity: item.quantity,
                  amount: parseFloat(item.unit_price) * item.quantity,
                  status: order.status,
                });
              });
            });
            newData.recentTransactions = txs.slice(0, 10); // Top 10 for preview
          }
        }

        if (isAdmin) {
          const [userRes, appealRes] = await Promise.all([
            api.get("/auth/users/"),
            api.get("/auth/appeals/pending-count/"),
          ]);
          if (isMounted) {
            newData.users = userRes.data.length;
            newData.appeals = appealRes.data.pending;
          }
        }

        if (isMounted) setData(newData);
      } catch (error) {
        console.error("Failed to load report data", error);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchData();
    return () => { isMounted = false; };
  }, [isAdmin, isStoreManager, isOrderManager, dateRange]);

  // --- Export CSV ---
  const handleExportCSV = () => {
    if (data.recentTransactions.length === 0) return;

    const headers = ["Order ID", "Date", "Customer Name", "Customer Email", "Product Name", "Quantity", "Amount (ETB)", "Status"];
    
    const rows = data.recentTransactions.map(tx => [
      tx.id,
      tx.date,
      `"${tx.full_name}"`, // Wrapped in quotes in case name has commas
      tx.user_email,
      `"${tx.product_name}"`,
      tx.quantity,
      tx.amount,
      tx.status
    ]);

    const csvContent = "data:text/csv;charset=utf-8," 
      + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
      
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `transaction_report_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // --- Export PDF ---
  const handlePrintPDF = () => {
    window.print(); 
  };

  const revenueData = [
    { name: "Week 1", revenue: data.revenue * 0.2 },
    { name: "Week 2", revenue: data.revenue * 0.3 },
    { name: "Week 3", revenue: data.revenue * 0.25 },
    { name: "Week 4", revenue: data.revenue * 0.25 },
  ];

  const orderStatusData = [
    { name: "Pending", value: data.orders.pending },
    { name: "Paid", value: data.orders.paid },
    { name: "Delivered", value: data.orders.delivered },
  ].filter(d => d.value > 0);

  if (loading) {
    return (
      <div className="flex h-[80vh] items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#088F61]"></div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6 bg-gray-50 dark:bg-gray-950 print:bg-white text-gray-900 dark:text-gray-100">
      {/* Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        
        <div className="flex items-center gap-2">
          <select 
            value={dateRange} 
            onChange={(e) => setDateRange(e.target.value)}
            className="border border-gray-300 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 outline-none focus:ring-2 focus:ring-[#088F61]"
          >
            <option value="7">Last 7 Days</option>
            <option value="30">Last 30 Days</option>
            <option value="90">Last 90 Days</option>
          </select>
          <button onClick={handleExportCSV} className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded-lg hover:bg-gray-50 transition-colors">
            <Download className="w-4 h-4" /> <span className="hidden sm:inline">Export CSV</span>
          </button>
          <button onClick={handlePrintPDF} className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-white bg-[#088F61] rounded-lg hover:bg-[#088F61]/90 transition-colors">
            <FileText className="w-4 h-4" /> <span className="hidden sm:inline">Print PDF</span>
          </button>
        </div>
      </div>

      {/* --- PRINT ONLY HEADER --- */}
      <div className="hidden print:block mb-8">
        <h1 className="text-3xl font-bold">Store Report</h1>
        <p className="text-gray-500">Generated on {new Date().toLocaleDateString()}</p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 print:grid-cols-4">
        {(isAdmin || isOrderManager) && (
          <KpiCard title="Total Revenue" value={`${data.revenue.toLocaleString()} ETB`} icon={CircleDollarSign} color="text-[#088F61]" bg="bg-[#088F61]/10" />
        )}
        {(isAdmin || isOrderManager) && (
          <KpiCard title="Total Orders" value={data.orders.total.toLocaleString()} icon={ShoppingCart} color="text-blue-600" bg="bg-blue-100" />
        )}
        {(isAdmin || isStoreManager) && (
          <KpiCard title="Active Products" value={data.products.toLocaleString()} icon={Package} color="text-amber-600" bg="bg-amber-100" />
        )}
        {isAdmin && (
          <KpiCard title="Total Users" value={data.users.toLocaleString()} icon={Users} color="text-purple-600" bg="bg-purple-100" />
        )}
      </div>

      {/* Detailed Exportable Table (Replaces the charts for PDF layout) */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-sm overflow-hidden print:block">
        <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-800 flex justify-between items-center">
          <h3 className="text-sm font-semibold">Recent Transactions (Exportable Data)</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50 dark:bg-gray-800/50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-6 py-3 font-medium">Order ID</th>
                <th className="px-6 py-3 font-medium">Date</th>
                <th className="px-6 py-3 font-medium">Customer</th>
                <th className="px-6 py-3 font-medium">Product</th>
                <th className="px-6 py-3 font-medium text-right">Qty</th>
                <th className="px-6 py-3 font-medium text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {data.recentTransactions.map((tx) => (
                <tr key={`${tx.id}-${tx.product_name}`} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                  <td className="px-6 py-3 font-mono text-xs text-gray-500">#{tx.id}</td>
                  <td className="px-6 py-3 text-gray-600 dark:text-gray-300">{tx.date}</td>
                  <td className="px-6 py-3">
                    <div className="font-medium">{tx.full_name}</div>
                    <div className="text-xs text-gray-500">{tx.user_email}</div>
                  </td>
                  <td className="px-6 py-3 font-medium">{tx.product_name}</td>
                  <td className="px-6 py-3 text-right">{tx.quantity}</td>
                  <td className="px-6 py-3 text-right font-semibold text-[#088F61]">{tx.amount.toLocaleString()} ETB</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Charts (Hidden on print for clean PDF) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 print:hidden">
        {(isAdmin || isOrderManager) && (
          <div className="lg:col-span-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-4 sm:p-6 shadow-sm">
            <h3 className="text-sm font-semibold mb-4">Revenue Trend</h3>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={revenueData}>
                  <defs>
                    <linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#088F61" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#088F61" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#374151" opacity={0.2} />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 12 }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="revenue" stroke="#088F61" strokeWidth={3} fill="url(#colorRev)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function KpiCard({ title, value, icon: Icon, color, bg }: any) {
  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-5 shadow-sm print:border-gray-300">
      <div className="flex justify-between items-start">
        <div>
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">{title}</p>
          <p className="text-2xl font-bold mt-2">{value}</p>
        </div>
        <div className={`p-2.5 rounded-lg ${bg} ${color}`}>
          <Icon className="w-5 h-5" />
        </div>
      </div>
    </div>
  );
}