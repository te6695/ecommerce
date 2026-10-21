import { useEffect, useState, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Printer, ArrowLeft, CheckCircle2, XCircle, Clock, AlertCircle } from "lucide-react";
import api from "../../api/axios";

type OrderItem = {
  id: string;
  product_name: string;
  unit_price: string;
  quantity: number;
  subtotal: string;
};

type Refund = {
  id: number;
  status: "requested" | "approved" | "rejected" | "paid";
  reason: string;
  amount: string;
  review_note: string;
  created_at: string;
};

type Order = {
  id: string;
  status: string;
  status_display: string;
  full_name: string;
  phone: string;
  shipping_address: string;
  note: string;
  user_email: string; // <--- ADDED THIS
  total_amount: string;
  created_at: string;
  paid_at: string | null;
  items: OrderItem[];
  refund: Refund | null;
};

export default function OrderReceipt() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const printRef = useRef<HTMLDivElement>(null);

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  useEffect(() => {
    api
      .get(`/store/orders/${id}/`)
      .then(({ data }) => setOrder(data))
      .catch((e: any) => setErr(e.response?.data?.error || "Could not load receipt."))
      .finally(() => setLoading(false));
  }, [id]);

  const handlePrint = () => {
    window.print();
  };

  if (loading) return <div className="p-8 text-center text-gray-500">Loading receipt...</div>;
  if (err) return <div className="p-8 text-red-600 text-center">{err}</div>;
  if (!order) return null;

  return (
    <div className="p-4 md:p-8 max-w-3xl mx-auto">
      {/* --- Controls (Hidden when printing) --- */}
      <div className="flex items-center justify-between mb-6 print:hidden">
        <button
          onClick={() => navigate("/orders")}
          className="flex items-center gap-2 text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100"
        >
          <ArrowLeft className="w-4 h-4" /> Back to orders
        </button>
        <button
          onClick={handlePrint}
          className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700"
        >
          <Printer className="w-4 h-4" /> Print / Save PDF
        </button>
      </div>

      {/* --- Printable Area --- */}
      <div 
        ref={printRef}
        className="print-only bg-white text-black p-8 md:p-12 rounded-lg shadow-sm border border-gray-200"
        style={{ direction: "ltr" }}
      >
        {/* Header */}
        <div className="text-center border-b pb-6 mb-6">
          <h1 className="text-3xl font-bold mb-2 text-black">Shop</h1>
          <p className="text-sm text-gray-500">Official Purchase Receipt</p>
        </div>

        {/* Meta Info */}
        <div className="grid grid-cols-2 gap-4 mb-8 text-sm">
          <div>
            <p className="text-gray-500 mb-1">Billed To:</p>
            <p className="font-semibold">{order.full_name}</p>
            <p>{order.user_email}</p> {/* <--- ADDED EMAIL HERE */}
            <p>{order.phone}</p>
            <p className="whitespace-pre-wrap">{order.shipping_address}</p>
          </div>
          <div className="text-right">
            <p className="text-gray-500 mb-1">Receipt Details:</p>
            <p><span className="font-semibold">Order ID:</span> #{order.id.slice(0, 8).toUpperCase()}</p>
            <p><span className="font-semibold">Date:</span> {new Date(order.created_at).toLocaleString()}</p>
            {order.paid_at && (
              <p><span className="font-semibold">Paid On:</span> {new Date(order.paid_at).toLocaleString()}</p>
            )}
            <p>
              <span className="font-semibold">Status:</span>{" "}
              <span className="uppercase">{order.status_display}</span>
            </p>
          </div>
        </div>

        {/* Items Table */}
        <table className="w-full mb-8 text-sm">
          <thead>
            <tr className="border-b-2 border-gray-300 text-left">
              <th className="py-2">Item</th>
              <th className="py-2 text-center">Qty</th>
              <th className="py-2 text-right">Unit Price</th>
              <th className="py-2 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((item) => (
              <tr key={item.id} className="border-b border-gray-100">
                <td className="py-3">{item.product_name}</td>
                <td className="py-3 text-center">{item.quantity}</td>
                <td className="py-3 text-right">{item.unit_price} ETB</td>
                <td className="py-3 text-right">{item.subtotal} ETB</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Totals */}
        <div className="flex justify-end mb-10">
          <div className="w-1/2">
            <div className="flex justify-between py-1">
              <span className="text-gray-500">Subtotal:</span>
              <span>{order.total_amount} ETB</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-gray-500">Shipping:</span>
              <span>Free</span>
            </div>
            <div className="flex justify-between py-2 border-t-2 border-gray-300 mt-2 text-lg font-bold">
              <span>Total Paid:</span>
              <span>{order.total_amount} ETB</span>
            </div>
          </div>
        </div>

        {/* Refund / Order Note */}
        {order.note && (
          <div className="mb-6 text-sm">
            <p className="font-semibold mb-1">Order Note:</p>
            <p className="text-gray-600 italic">"{order.note}"</p>
          </div>
        )}

        {order.refund && (
          <div className="mt-8 border rounded-lg p-4 text-sm bg-gray-50">
            <p className="font-semibold mb-2 flex items-center gap-2">
              {order.refund.status === "paid" && <CheckCircle2 className="w-4 h-4 text-green-600" />}
              {order.refund.status === "requested" && <Clock className="w-4 h-4 text-orange-500" />}
              {order.refund.status === "approved" && <AlertCircle className="w-4 h-4 text-blue-500" />}
              {order.refund.status === "rejected" && <XCircle className="w-4 h-4 text-red-500" />}
              Refund Status: <span className="uppercase">{order.refund.status}</span>
            </p>
            <p><span className="font-semibold">Reason:</span> {order.refund.reason}</p>
            <p><span className="font-semibold">Amount:</span> {order.refund.amount} ETB</p>
            {order.refund.review_note && (
              <p><span className="font-semibold">Admin Note:</span> {order.refund.review_note}</p>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="mt-12 pt-6 border-t text-center text-xs text-gray-500">
          <p>Thank you for shopping with us!</p>
          <p>If you have any questions, contact support@aistore.local</p>
          <p className="mt-2">This is a computer-generated receipt and requires no signature.</p>
        </div>
      </div>
    </div>
  );
}