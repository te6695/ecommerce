import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { ReceiptText, Clock, AlertTriangle } from "lucide-react";
import api from "../../api/axios";

export default function OrderHome() {
  const { user } = useAuth();

  const [stats, setStats] = useState({
    orders: 0,
    pendingRefunds: 0,
    shippingIssues: 0,
  });

  useEffect(() => {
    // TODO: wire these up when endpoints are ready
     api.get("/store/manage/orders/", { params: { status: "paid" } })
       .then(({ data }) => setStats((s) => ({ ...s, orders: data.length })));
     api.get("/store/manage/refunds/", { params: { status: "requested" } })
     .then(({ data }) => setStats((s) => ({ ...s, pendingRefunds: data.length })));
  }, []);

  return (
    <div className="w-full">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">
          Welcome, {user?.full_name || user?.email}
        </h1>
        <p className="text-gray-500 text-sm">Order manager dashboard</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <Stat label="Active orders" value={stats.orders} icon={ReceiptText} />
        <Stat
          label="Pending refunds"
          value={stats.pendingRefunds}
          icon={Clock}
        />
        <Stat
          label="Shipping issues"
          value={stats.shippingIssues}
          icon={AlertTriangle}
        />
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg p-3 shadow-sm">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[11px] font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
          {label}
        </span>
        <Icon className="w-4 h-4 text-gray-400" />
      </div>
      <div className="text-xl font-bold text-gray-900 dark:text-gray-100">
        {value}
      </div>
    </div>
  );
}