import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { ReceiptText, Clock, AlertTriangle } from "lucide-react";
import api from "../../api/axios";

export default function OrderHome() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [stats, setStats] = useState({
    orders: 0,
    pendingRefunds: 0,
    shippingIssues: 0,
  });

  useEffect(() => {
    // 1) Paid orders awaiting delivery confirmation
    api
      .get("/store/manage/orders/", { params: { status: "paid" } })
      .then(({ data }) =>
        setStats((s) => ({ ...s, orders: data.length }))
      )
      .catch(() => {});

    // 2) Refunds still awaiting review
    api
      .get("/store/manage/refunds/", { params: { status: "requested" } })
      .then(({ data }) =>
        setStats((s) => ({ ...s, pendingRefunds: data.length }))
      )
      .catch(() => {});

    // 3) Orders stuck in paid/processing for > 24h
    api
      .get("/store/manage/shipping/review/", { params: { hours: 24 } })
      .then(({ data }) =>
        setStats((s) => ({ ...s, shippingIssues: data.length }))
      )
      .catch(() => {});
  }, []);

  return (
    <div className="w-full">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">
          Welcome, {user?.full_name || user?.email}
        </h1>
        <p className="text-gray-500 text-sm">Order manager dashboard</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Stat
          label="Active orders"
          value={stats.orders}
          icon={ReceiptText}
          hint="Paid, awaiting delivery confirmation"
          onClick={() => navigate("/staff/orders")}
        />
        <Stat
          label="Pending refunds"
          value={stats.pendingRefunds}
          icon={Clock}
          hint="Refunds waiting for your review"
          onClick={() => navigate("/staff/refunds")}
        />
        <Stat
          label="Shipping issues"
          value={stats.shippingIssues}
          icon={AlertTriangle}
          hint="Paid but not delivered for over 24 hours"
          onClick={() => navigate("/staff/shipping/review")}
        />
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  icon: Icon,
  hint,
  onClick,
}: {
  label: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
  hint?: string;
  onClick?: () => void;
}) {
  const Comp: any = onClick ? "button" : "div";
  return (
    <Comp
      onClick={onClick}
      title={hint}
      className={
        "w-full text-left border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg p-3 shadow-sm transition " +
        (onClick
          ? "hover:bg-gray-50 dark:hover:bg-gray-800/50 cursor-pointer"
          : "")
      }
    >
      <div className="flex items-center justify-between mb-1">
        <span className="text-[11px] font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
          {label}
        </span>
        <Icon className="w-4 h-4 text-gray-400" />
      </div>
      <div className="text-xl font-bold text-gray-900 dark:text-gray-100">
        {value}
      </div>
      {hint && (
        <p className="text-[10px] text-gray-500 mt-1 leading-snug">{hint}</p>
      )}
    </Comp>
  );
}