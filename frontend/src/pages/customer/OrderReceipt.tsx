import { useEffect, useState, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Printer, ArrowLeft, CheckCircle2, XCircle, Clock, AlertCircle } from "lucide-react";
import api from "../../api/axios";

type OrderItem = {
  id: string;
  product_name: string;
  unit_price: string;
  quantity: number;
  subtotal: string;
  product_image_url?: string | null;
  image?: string | null;     // from serializer
  color?: string;
  size?: string;
};

type Refund = {
  id: number; status: "requested" | "approved" | "rejected" | "paid";
  reason: string; amount: string; review_note: string; created_at: string;
};
type Order = {
  id: string; status: string; status_display: string; full_name: string;
  phone: string; shipping_address: string; note: string; user_email: string;
  total_amount: string; created_at: string; paid_at: string | null;
  items: OrderItem[]; refund: Refund | null;
};

export default function OrderReceipt() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const printRef = useRef<HTMLDivElement>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.get(`/store/orders/${id}/`)
      .then(({ data }) => setOrder(data))
      .catch((e: any) => setErr(e.response?.data?.error || t("common.could_not_load_receipt")))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="p-8 text-center text-gray-500">{t("receipt.loading")}</div>;
  if (err) return <div className="p-8 text-red-600 text-center">{err}</div>;
  if (!order) return null;

  return (
    <div className="p-4 md:p-8 max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-6 print:hidden">
        <button
          onClick={() => navigate("/orders")}
          className="flex items-center gap-2 text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100"
        >
          <ArrowLeft className="w-4 h-4" /> {t("receipt.back_to_orders")}
        </button>
        <button
          onClick={() => window.print()}
          className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700"
        >
          <Printer className="w-4 h-4" /> {t("receipt.print")}
        </button>
      </div>

      <div
        ref={printRef}
        className="print-only bg-white text-black p-8 md:p-12 rounded-lg shadow-sm border border-gray-200"
        style={{ direction: "ltr" }}
      >
        <div className="text-center border-b pb-6 mb-6">
          <h4 className="text-3xl font-bold mb-2 text-black">{t("common.shop")}</h4>
          <p className="text-sm text-gray-500">{t("receipt.official_receipt")}</p>
        </div>

        <div className="grid grid-cols-2 gap-4 mb-8 text-sm">
          <div>
            <p className="text-gray-500 mb-1">{t("receipt.billed_to")}</p>
            <p className="font-semibold">{order.full_name}</p>
            <p>{order.user_email}</p>
            <p>{order.phone}</p>
            <p className="whitespace-pre-wrap">{order.shipping_address}</p>
          </div>
          <div className="text-right">
            <p className="text-gray-500 mb-1">{t("receipt.receipt_details")}</p>
            <p><span className="font-semibold">{t("receipt.order_id")}</span> #{order.id.slice(0, 8).toUpperCase()}</p>
            <p><span className="font-semibold">{t("receipt.date")}</span> {new Date(order.created_at).toLocaleString()}</p>
            {order.paid_at && (
              <p><span className="font-semibold">{t("receipt.paid_on")}</span> {new Date(order.paid_at).toLocaleString()}</p>
            )}
            <p>
              <span className="font-semibold">{t("receipt.status")}</span>{" "}
              <span className="uppercase">{order.status_display}</span>
            </p>
          </div>
        </div>

        {/* ITEMS TABLE — with image column */}
        <table className="w-full mb-8 text-sm">
          <thead>
            <tr className="border-b-2 border-gray-300 text-left">
              <th className="py-2 w-14">{""}</th>
              <th className="py-2">{t("receipt.item")}</th>
              <th className="py-2 text-center">{t("receipt.qty")}</th>
              <th className="py-2 text-right">{t("receipt.unit_price")}</th>
              <th className="py-2 text-right">{t("receipt.total")}</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((item) => {
              const imgSrc = item.image || item.product_image_url || null;
              return (
                <tr key={item.id} className="border-b border-gray-100 align-top">
                  <td className="py-3 pr-2">
                    <div
                      className="w-12 h-12 rounded-md overflow-hidden bg-gray-100 border border-gray-200 flex items-center justify-center"
                      style={{ printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}
                    >
                      {imgSrc ? (
                        <img
                          src={imgSrc}
                          alt={item.product_name}
                          className="w-full h-full object-cover"
                          style={{ width: "48px", height: "48px", objectFit: "cover" }}
                        />
                      ) : (
                        <span className="text-[10px] text-gray-400">—</span>
                      )}
                    </div>
                  </td>
                  <td className="py-3">
                    <div className="font-medium">{item.product_name}</div>
                    {(item.color || item.size) && (
                      <div className="text-[11px] text-gray-500 mt-0.5">
                        {item.color && <span>{t("common.color", "Color")}: {item.color}</span>}
                        {item.color && item.size && <span className="mx-1">·</span>}
                        {item.size && <span>{t("common.size", "Size")}: {item.size}</span>}
                      </div>
                    )}
                  </td>
                  <td className="py-3 text-center">{item.quantity}</td>
                  <td className="py-3 text-right">{item.unit_price} {t("common.etb")}</td>
                  <td className="py-3 text-right">{item.subtotal} {t("common.etb")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="flex justify-end mb-10">
          <div className="w-1/2">
            <div className="flex justify-between py-1">
              <span className="text-gray-500">{t("receipt.subtotal")}</span>
              <span>{order.total_amount} {t("common.etb")}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-gray-500">{t("receipt.shipping")}</span>
              <span>{t("receipt.free")}</span>
            </div>
            <div className="flex justify-between py-2 border-t-2 border-gray-300 mt-2 text-lg font-bold">
              <span>{t("receipt.total_paid")}</span>
              <span>{order.total_amount} {t("common.etb")}</span>
            </div>
          </div>
        </div>

        {order.note && (
          <div className="mb-6 text-sm">
            <p className="font-semibold mb-1">{t("receipt.order_note")}</p>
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
              {t("receipt.refund_status")} <span className="uppercase">{order.refund.status}</span>
            </p>
            <p><span className="font-semibold">{t("receipt.reason")}</span> {order.refund.reason}</p>
            <p><span className="font-semibold">{t("receipt.amount")}</span> {order.refund.amount} {t("common.etb")}</p>
            {order.refund.review_note && (
              <p><span className="font-semibold">{t("receipt.admin_note")}</span> {order.refund.review_note}</p>
            )}
          </div>
        )}

        <div className="mt-12 pt-6 border-t text-center text-xs text-gray-500">
          <img
            src="/sign.png"
            alt="Receipt logo"
            className="mx-auto mb-3 h-10 w-auto object-contain"
          />
          <p>{t("receipt.thank_you")}</p>
          <p>{t("receipt.contact")}</p>
          <p className="mt-2">{t("receipt.computer_generated")}</p>
        </div>
      </div>
    </div>
  );
}