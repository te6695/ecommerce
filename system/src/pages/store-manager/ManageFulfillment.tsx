import { useEffect, useState, useRef } from "react";
import api from "../../api/axios";
import {
  Printer, PackageCheck, Box, QrCode, Truck, Trash2,
  CheckCircle2, Camera, ScanLine,
  AlertTriangle, Send, X, Loader2, DollarSign,
} from "lucide-react";
import QRCode from "react-qr-code";
import { Html5Qrcode } from "html5-qrcode";

type RefundLite = {
  id: number;
  status: string;
  resolution_type: "refund_amount" | "replacement" | string;
  amount: string;
  reason: string;
  store_received: boolean;
  replacement_dispatched: boolean;
};

type OrderItemLite = {
  id: string;
  product_name: string;
  quantity: number;
  color?: string;
  size?: string;
  product_image_url?: string | null;
  image?: string | null;
};

type OrderLite = {
  id: string;
  status: string;
  full_name: string;
  phone: string;
  shipping_address: string;
  total_amount: string;
  items: {
    id: string;
    product_name: string;
    quantity: number;
    color?: string;
    size?: string;
    product_image_url?: string | null;
    image?: string | null;
  }[];
  refund: RefundLite | null;
};

type Tab = "queue" | "approved" | "returns" | "shipped";

export default function ManageFulfillment() {
  const [orders, setOrders] = useState<OrderLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<Tab>("queue");

  const [scanTarget, setScanTarget] = useState<{
    order: OrderLite;
    endpoint: string;
    action: "pickup" | "receive" | "replace" | "dispatch_pickup";
    title: string;
    successMessage: string;
  } | null>(null);

  const [payTarget, setPayTarget] = useState<OrderLite | null>(null);

  const loadOrders = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/store/manage/orders/?status=all");
      const filtered = data.filter(
        (o: OrderLite) =>
          o.status === "paid" ||
          o.status === "processing" ||
          o.status === "replacement_ready" ||
          o.status === "shipped" ||
          o.status === "refund_approved" ||
          o.status === "returning_to_store" ||
          o.status === "returned_to_store"
      );
      setOrders(filtered);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const markAsPacked = async (id: string) => {
    try {
      await api.post(`/store/manage/orders/${id}/pack/`);
      loadOrders();
    } catch (e: any) {
      alert(e.response?.data?.error || "Failed to pack order");
    }
  };

  const hideOrder = (id: string) => {
    if (
      !window.confirm(
        "Are you sure you want to hide this order from the store page? " +
        "It will still be visible to the customer and shipper."
      )
    ) {
      return;
    }
    setOrders((prev) => prev.filter((o) => o.id !== id));
  };

  // ============================================================
  // PRINT SLIP — now includes product images
  // ============================================================
  const printSlip = (order: OrderLite) => {
    const printWindow = window.open("", "", "width=800,height=900");
    if (!printWindow) return;

    const qrSvg = document.getElementById(`qr-${order.id}`)?.innerHTML;
    const isReplacement = order.refund?.resolution_type === "replacement";

    const refundBanner = isReplacement
      ? `<div style="background:#fef3c7;padding:12px;border-radius:8px;margin:16px 0;">
           <b>REPLACEMENT ORDER</b> — Original product returned.
           Deliver the replacement product. <br/>
           <small>Reason: ${order.refund?.reason || ""}</small>
         </div>`
      : "";

    const itemRows = order.items
      .map((item) => {
        const imgSrc = item.image || item.product_image_url || "";
        const metaParts: string[] = [];
        if (item.color) metaParts.push(item.color);
        if (item.size) metaParts.push(item.size);
        const meta = metaParts.length ? ` (${metaParts.join(", ")})` : "";

        return `
          <tr>
            <td style="width:64px;padding:10px 8px;vertical-align:middle;">
              ${imgSrc
            ? `<img src="${imgSrc}" alt="${item.product_name}"
                          style="width:56px;height:56px;object-fit:cover;border-radius:6px;border:1px solid #ddd;display:block;" />`
            : `<div style="width:56px;height:56px;border-radius:6px;border:1px dashed #ccc;display:flex;align-items:center;justify-content:center;font-size:10px;color:#999;">—</div>`
          }
            </td>
            <td style="padding:10px 8px;vertical-align:middle;">
              <div style="font-weight:600;">${item.product_name}${meta}</div>
            </td>
            <td style="padding:10px 8px;text-align:center;vertical-align:middle;">${item.quantity}</td>
          </tr>`;
      })
      .join("");

    printWindow.document.write(`
      <html>
        <head>
          <title>Packing Slip - ${order.id.slice(0, 8)}</title>
          <style>
            body { font-family: Arial, Helvetica, sans-serif; padding: 32px; color: #222; }
            .header { border-bottom: 2px solid #222; padding-bottom: 16px; margin-bottom: 20px; }
            .title { font-size: 24px; font-weight: 700; margin: 0; }
            .subtitle { color: #666; margin-top: 6px; }
            .info { margin: 18px 0; }
            .info p { margin: 7px 0; }
            table { width: 100%; border-collapse: collapse; margin-top: 20px; }
            th, td { border-bottom: 1px solid #ddd; padding: 10px 8px; text-align: left; }
            th { background: #f5f5f5; font-size: 12px; text-transform: uppercase; letter-spacing: .04em; }
            .verification { margin-top: 36px; padding-top: 24px; border-top: 2px dashed #bbb; text-align: center; }
            .qr { width: 240px; height: 240px; margin: 18px auto; }
            .instruction { font-size: 13px; color: #555; max-width: 420px; margin: 0 auto; line-height: 1.5; }
            .order-code { font-family: monospace; font-size: 16px; font-weight: 700; margin-top: 10px; }
            @media print {
              body { padding: 20px; }
              img { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
              table, tr, td, th { page-break-inside: avoid; }
            }
          </style>
        </head>
        <body>
          <div class="header">
            <h1 class="title">${isReplacement ? "REPLACEMENT SLIP" : "PACKING SLIP"}</h1>
            <div class="subtitle">Customer Delivery Verification</div>
          </div>
          ${refundBanner}
          <div class="info">
            <p><b>Order ID:</b> ${order.id}</p>
            <p><b>Customer:</b> ${order.full_name}</p>
            <p><b>Phone:</b> ${order.phone}</p>
            <p><b>Address:</b> ${order.shipping_address}</p>
          </div>
          <table>
            <thead>
              <tr>
                <th style="width:64px;"></th>
                <th>Product</th>
                <th style="text-align:center;width:80px;">Quantity</th>
              </tr>
            </thead>
            <tbody>
              ${itemRows}
            </tbody>
          </table>
          <div class="verification">
            <div><b>SHIPPER &amp; CUSTOMER VERIFICATION</b></div>
            <div class="qr">${qrSvg || ""}</div>
            <div class="order-code">${order.id}</div>
            <p class="instruction">
              Shipper: Scan this QR code to verify pickup. <br/>
              Customer: Scan this code to verify delivery.
            </p>
          </div>
        </body>
      </html>
    `);

    printWindow.document.close();
    setTimeout(() => {
      printWindow.focus();
      printWindow.print();
    }, 500);
  };

  const displayedOrders = orders.filter((o) => {
    if (activeTab === "queue") {
      return o.status === "paid" || o.status === "processing";
    }
    if (activeTab === "approved") {
      return o.status === "refund_approved";
    }
    if (activeTab === "returns") {
      return (
        o.status === "returning_to_store" ||
        o.status === "returned_to_store" ||
        o.status === "replacement_ready"
      );
    }
    return o.status === "shipped";
  });

  const counts = {
    queue: orders.filter((o) => o.status === "paid" || o.status === "processing").length,
    approved: orders.filter((o) => o.status === "refund_approved").length,
    returns: orders.filter(
      (o) =>
        o.status === "returning_to_store" ||
        o.status === "returned_to_store" ||
        o.status === "replacement_ready"
    ).length,
    shipped: orders.filter((o) => o.status === "shipped").length,
  };

  if (loading) {
    return (
      <div className="p-6 text-gray-500 animate-pulse">
        Loading fulfillment queue...
      </div>
    );
  }

  return (
    <div className="w-full max-w-5xl mx-auto p-4 sm:p-6">
      <div className="mb-6">
        <div className="flex items-center gap-2">
          <Box className="w-6 h-6 text-blue-600" />
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">
            Store Fulfillment
          </h1>
        </div>
        <p className="text-sm text-gray-500 mt-1">
          Print package slips, pack orders, and process customer returns.
        </p>
      </div>

      <div className="flex border-b border-gray-200 dark:border-gray-800 mb-6 overflow-x-auto">
        <TabButton
          active={activeTab === "queue"}
          onClick={() => setActiveTab("queue")}
          label="Packing Queue"
          count={counts.queue}
          color="blue"
        />
        <TabButton
          active={activeTab === "approved"}
          onClick={() => setActiveTab("approved")}
          label="Approved Returns"
          count={counts.approved}
          color="amber"
        />
        <TabButton
          active={activeTab === "returns"}
          onClick={() => setActiveTab("returns")}
          label="Returns & Replacements"
          count={counts.returns}
          color="orange"
        />
        <TabButton
          active={activeTab === "shipped"}
          onClick={() => setActiveTab("shipped")}
          label="Shipped (Re-print)"
          count={counts.shipped}
          color="blue"
        />
      </div>

      {displayedOrders.length === 0 ? (
        <div className="text-center py-12 bg-white dark:bg-gray-900 rounded-xl border border-dashed border-gray-300 dark:border-gray-700">
          <PackageCheck className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 font-medium">
            {activeTab === "queue" && "All caught up! No orders waiting to be packed."}
            {activeTab === "approved" && "No approved refunds awaiting pickup."}
            {activeTab === "returns" && "No pending returns or replacements."}
            {activeTab === "shipped" && "No recently shipped orders."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {displayedOrders.map((order) => {
            const refund = order.refund;
            const isReplacement = refund?.resolution_type === "replacement";
            const isMoney = refund?.resolution_type === "refund_amount";

            return (
              <div
                key={order.id}
                className="border border-gray-200 dark:border-gray-800 p-4 rounded-xl bg-white dark:bg-gray-900 shadow-sm"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <h3 className="font-bold text-lg text-gray-900 dark:text-white">
                        #{order.id.slice(0, 8)}
                      </h3>
                      <StatusBadge status={order.status} />
                      {isReplacement && (
                        <span className="bg-amber-100 text-amber-700 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">
                          Replacement
                        </span>
                      )}
                      {isMoney && refund?.status === "approved" && (
                        <span className="bg-blue-100 text-blue-700 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">
                          Money Refund
                        </span>
                      )}
                    </div>

                    <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
                      {order.full_name}
                    </p>
                    <p className="text-xs text-gray-500">
                      {order.items.length} items · {order.total_amount} ETB
                    </p>

                    {refund && (
                      <p className="text-[11px] text-gray-500 mt-1">
                        <b>Reason:</b> {refund.reason}
                      </p>
                    )}

                    {/* Mini product strip so the operator sees the item(s) without printing */}
                    {order.items.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {order.items.slice(0, 4).map((it) => {
                          const src = it.image || it.product_image_url || "";
                          return src ? (
                            <div
                              key={it.id}
                              className="w-9 h-9 rounded overflow-hidden border border-gray-200 dark:border-gray-700 shrink-0"
                            >
                              <ImgWithFallback
                                src={src}
                                alt={it.product_name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          ) : null;
                        })}
                      </div>
                    )}

                  </div>

                  <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                    {order.status !== "returning_to_store" && (
                      <button
                        onClick={() => printSlip(order)}
                        className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg text-sm font-medium"
                      >
                        <Printer size={16} />
                        Print Slip
                      </button>
                    )}

                    {order.status === "paid" && (
                      <button
                        onClick={() => markAsPacked(order.id)}
                        className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium"
                      >
                        <PackageCheck size={16} />
                        Mark Packed
                      </button>
                    )}
                    {order.status === "processing" && (
                      <div className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-sm font-bold">
                        <PackageCheck size={16} />
                        Packed — Awaiting Shipper
                      </div>
                    )}

                    {order.status === "refund_approved" && (
                      <div className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-50 text-amber-700 border border-amber-200 rounded-lg text-sm font-bold">
                        <Truck size={16} />
                        Shipper En Route
                      </div>
                    )}

                    {order.status === "returning_to_store" && (
                      <button
                        onClick={() =>
                          setScanTarget({
                            order,
                            endpoint: "/store/manage/orders/refund-scan/",
                            action: "receive",
                            title: "Receive Returned Item",
                            successMessage:
                              "Item received at store. You can now process the refund.",
                          })
                        }
                        className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-orange-500 hover:bg-orange-600 text-white rounded-lg text-sm font-medium"
                      >
                        <ScanLine size={16} />
                        Scan to Receive
                      </button>
                    )}

                    {order.status === "replacement_ready" && isReplacement && (
                      <div className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-fuchsia-50 text-fuchsia-700 border border-fuchsia-200 rounded-lg text-sm font-bold">
                        <Truck size={16} />
                        Replacement Ready — Awaiting Shipper Pickup
                      </div>
                    )}

                    {order.status === "returned_to_store" && (
                      <>
                        {isReplacement ? (
                          <div className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-fuchsia-50 text-fuchsia-700 border border-fuchsia-200 rounded-lg text-sm font-bold">
                            <PackageCheck size={16} />
                            Replacement Prepared at Store
                          </div>
                        ) : (
                          <div className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-sm font-bold">
                            <DollarSign size={16} />
                            Final Step — Awaiting Refund Manager
                          </div>
                        )}
                      </>
                    )}

                    {order.status === "shipped" && (
                      <button
                        onClick={() => hideOrder(order.id)}
                        className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 dark:border-red-900 dark:bg-red-950/30 dark:hover:bg-red-900/50 rounded-lg text-sm font-medium transition-colors"
                      >
                        <Trash2 size={16} />
                        Hide
                      </button>
                    )}
                  </div>
                </div>

                <div id={`qr-${order.id}`} className="hidden">
                  <QRCode value={order.id} size={256} level="H" />
                </div>

                <div className="mt-3 flex items-center gap-2 text-[11px] text-gray-500">
                  <QrCode className="w-3.5 h-3.5" />
                  <span>
                    Printed QR identifies this order for shipper pickup,
                    delivery, and returns.
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {scanTarget && (
        <ScanActionModal
          orderId={scanTarget.order.id}
          endpoint={scanTarget.endpoint}
          action={scanTarget.action}
          title={scanTarget.title}
          successMessage={scanTarget.successMessage}
          onClose={() => setScanTarget(null)}
          onDone={() => {
            setScanTarget(null);
            loadOrders();
          }}
        />
      )}

      {payTarget && (
        <MarkPaidModal
          order={payTarget}
          onClose={() => setPayTarget(null)}
          onDone={() => {
            setPayTarget(null);
            loadOrders();
          }}
        />
      )}
    </div>
  );
}

// ============================================================================
// SCANNER MODAL
// ============================================================================
function ScanActionModal({
  orderId,
  endpoint,
  action,
  title,
  successMessage,
  onClose,
  onDone,
}: {
  orderId: string;
  endpoint: string;
  action: "pickup" | "receive" | "replace" | "dispatch_pickup";
  title: string;
  successMessage: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [starting, setStarting] = useState(true);
  const [error, setError] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [success, setSuccess] = useState(false);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const startedRef = useRef(false);
  const stoppedRef = useRef(false);
  const lockedRef = useRef(false);
  const scannerId = "fulfillment-scan-reader";

  useEffect(() => {
    let cancelled = false;

    const start = async () => {
      setStarting(true);
      setError("");
      lockedRef.current = false;
      stoppedRef.current = false;

      try {
        if (
          !window.isSecureContext &&
          window.location.hostname !== "localhost" &&
          window.location.hostname !== "127.0.0.1"
        ) {
          throw new Error("Camera requires HTTPS or localhost.");
        }

        const el = document.getElementById(scannerId);
        if (!el) throw new Error("Scanner element not found.");
        if (scannerRef.current || startedRef.current) return;

        const qr = new Html5Qrcode(scannerId);
        scannerRef.current = qr;

        await qr.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 250, height: 250 }, aspectRatio: 1.0 },
          async (decoded) => {
            if (lockedRef.current || cancelled) return;
            lockedRef.current = true;
            await handleScan(decoded);
          },
          () => { }
        );

        if (!cancelled) {
          startedRef.current = true;
          setStarting(false);
        }
      } catch (e: any) {
        if (!cancelled) {
          setStarting(false);
          setError(e?.message || "Could not start the camera.");
        }
      }
    };

    start();

    return () => {
      cancelled = true;
      const s = scannerRef.current;
      scannerRef.current = null;
      startedRef.current = false;

      if (s && !stoppedRef.current) {
        stoppedRef.current = true;
        Promise.resolve()
          .then(() => s.stop())
          .then(() => s.clear())
          .catch(() => { });
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  const handleScan = async (decodedText: string) => {
    setError("");
    const clean = decodedText.replace(/\*/g, "").trim();

    if (clean !== orderId) {
      setError(
        `Scanned code does not match this order (#${orderId.slice(0, 8)}).`
      );
      lockedRef.current = false;
      return;
    }

    setVerifying(true);
    try {
      await api.post(endpoint, {
        order_id: clean,
        scanned_code: clean,
        action,
      });
      setSuccess(true);
      setTimeout(() => {
        onDone();
      }, 1500);
    } catch (e: any) {
      const errMsg = e.response?.data?.error || "";

      if (errMsg === "Order is not in transit to store.") {
        setSuccess(true);
        setTimeout(() => {
          onDone();
        }, 1500);
        return;
      }

      setError(errMsg || "Verification failed.");
      setVerifying(false);
      lockedRef.current = false;
    }
  };

  const close = () => {
    const s = scannerRef.current;
    scannerRef.current = null;
    startedRef.current = false;

    if (s && !stoppedRef.current) {
      stoppedRef.current = true;
      Promise.resolve()
        .then(() => s.stop())
        .then(() => s.clear())
        .catch(() => { })
        .finally(() => onClose());
    } else {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-800 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-gray-800">
          <div className="flex items-center gap-2">
            <div className="bg-blue-100 dark:bg-blue-900/40 p-1.5 rounded-lg">
              <ScanLine className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                {title}
              </h3>
              <p className="text-[11px] text-gray-500">
                Order #{orderId.slice(0, 8)}
              </p>
            </div>
          </div>
          <button
            onClick={close}
            disabled={verifying}
            className="p-1.5 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4">
          <div className="relative w-full aspect-square max-h-[300px] overflow-hidden rounded-xl bg-black border border-gray-200 dark:border-gray-800 flex items-center justify-center">
            <div id={scannerId} className="w-full h-full [&>video]:object-cover [&>video]:w-full [&>video]:h-full" />

            {starting && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 text-white z-10">
                <Loader2 className="w-8 h-8 animate-spin mb-3 text-blue-500" />
                <p className="text-xs font-medium">Starting camera...</p>
              </div>
            )}
            {verifying && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 text-white z-20">
                <Loader2 className="w-8 h-8 animate-spin mb-3 text-blue-500" />
                <p className="text-xs font-medium">Verifying...</p>
              </div>
            )}
            {success && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 text-white z-20">
                <CheckCircle2 className="w-10 h-10 text-emerald-500 mb-2" />
                <p className="text-xs font-medium text-center px-4">{successMessage}</p>
              </div>
            )}
          </div>

          {error && (
            <div className="mt-3 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/20 px-3 py-2.5">
              <div className="flex gap-2.5">
                <Camera className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-semibold text-red-700 dark:text-red-400">
                    Scanner Error
                  </p>
                  <p className="text-[11px] text-red-600/90 dark:text-red-400/90 mt-0.5 leading-relaxed">
                    {error}
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="mt-4 flex gap-3 items-start bg-gray-50 dark:bg-gray-800/50 rounded-xl p-3 border border-gray-100 dark:border-gray-800">
            <div className="bg-white dark:bg-gray-800 p-1.5 rounded-md shadow-sm border border-gray-200 dark:border-gray-700 shrink-0">
              <QrCode className="w-4 h-4 text-gray-500" />
            </div>
            <div>
              <p className="text-[13px] font-semibold text-gray-800 dark:text-gray-200">
                Scan the package code
              </p>
              <p className="text-[11px] text-gray-500 leading-relaxed mt-0.5">
                Point your camera at the QR code printed on the package.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// MARK PAID MODAL
// ============================================================================
function MarkPaidModal({
  order,
  onClose,
  onDone,
}: {
  order: OrderLite;
  onClose: () => void;
  onDone: () => void;
}) {
  const refund = order.refund!;
  const [reference, setReference] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (!reference.trim()) {
      setError("Payment reference is required.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("action", "paid");
      fd.append("payment_reference", reference.trim());
      if (proof) fd.append("payment_proof", proof);
      await api.post(`/store/manage/refunds/${refund.id}/review/`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      onDone();
    } catch (e: any) {
      setError(e.response?.data?.error || "Failed to mark refund paid.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/60 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-gray-900 rounded-xl shadow-2xl border border-gray-200 dark:border-gray-800 p-5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Send className="w-4 h-4 text-blue-600" />
            <h3 className="text-base font-bold">Send Money Refund</h3>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-gray-500 mb-3">
          Order #{order.id.slice(0, 8)} ·{" "}
          <b className="text-gray-800 dark:text-gray-100">
            {refund.amount} ETB
          </b>
        </p>

        {error && (
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-2 py-1 mb-3">
            {error}
          </p>
        )}

        <input
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          placeholder="Bank / Telebirr Tx reference"
          className="w-full border rounded px-2.5 py-1.5 text-sm bg-white dark:bg-gray-800 dark:border-gray-700 mb-2 outline-none focus:ring-1 focus:ring-blue-500"
        />

        <input
          type="file"
          accept="image/*,application/pdf"
          onChange={(e) => setProof(e.target.files?.[0] || null)}
          className="text-xs mb-3 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-[11px] file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
        />

        <div className="flex gap-2">
          <button
            onClick={onClose}
            disabled={saving}
            className="flex-1 border border-gray-300 dark:border-gray-700 py-1.5 rounded text-sm hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={saving}
            className="flex-1 bg-blue-600 text-white py-1.5 rounded text-sm hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Mark Paid"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// SMALL UI HELPERS
// ============================================================================
function TabButton({
  active,
  onClick,
  label,
  count,
  color,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count: number;
  color: "blue" | "orange" | "amber";
}) {
  const activeColor: Record<string, string> = {
    blue: "border-blue-600 text-blue-600",
    orange: "border-orange-500 text-orange-600",
    amber: "border-amber-500 text-amber-600",
  };
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${active
          ? activeColor[color]
          : "border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
        }`}
    >
      {label}
      {count > 0 && (
        <span
          className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${active
              ? "bg-current text-white"
              : "bg-gray-200 dark:bg-gray-800 text-gray-600 dark:text-gray-400"
            }`}
        >
          {count}
        </span>
      )}
    </button>
  );
}
function ImgWithFallback({
    src,
    alt,
    className = "",
  }: {
    src?: string | null;
    alt: string;
    className?: string;
  }) {
    const [failed, setFailed] = useState(false);

    if (!src || failed) {
      return (
        <div className="w-full h-full flex items-center justify-center bg-gray-100 dark:bg-gray-800 text-gray-400 text-[10px]">
          {alt?.slice(0, 2).toUpperCase() || "—"}
        </div>
      );
    }
    return (
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={className}
      />
    );
  }

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    paid: {
      label: "Paid",
      cls: "bg-blue-100 text-blue-700",
    },
    processing: {
      label: "Ready",
      cls: "bg-emerald-100 text-emerald-700",
    },
    replacement_ready: {
      label: "Replacement Ready",
      cls: "bg-fuchsia-100 text-fuchsia-700",
    },
    shipped: {
      label: "Shipped",
      cls: "bg-indigo-100 text-indigo-700",
    },
    refund_approved: {
      label: "Awaiting Pickup",
      cls: "bg-amber-100 text-amber-700",
    },
    returning_to_store: {
      label: "In Transit to Store",
      cls: "bg-cyan-100 text-cyan-700",
    },
    returned_to_store: {
      label: "Received at Store",
      cls: "bg-teal-100 text-teal-700",
    },
  };
  const cfg = map[status];
  if (!cfg) return null;
  return (
    <span
      className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase flex items-center gap-1 ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
}