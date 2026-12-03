import { useEffect, useState, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  Search, ChevronRight, ShieldCheck, ShieldAlert, RefreshCw, 
  X, AlertTriangle, MessageSquare, MapPin, Clock, Camera, ScanLine, CheckCircle2
} from "lucide-react";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { Html5Qrcode } from "html5-qrcode";
import api from "../../api/axios";
import RefundChat from "../customer/RefundChat";

// Fix leaflet marker icon
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

type OrderItem = { id: string; product_name: string; unit_price: string; quantity: number; subtotal: string; };
type Refund = { id: number; status: string; reason: string; reason_type_display: string; has_chat: boolean; chat_status: string | null; };

type Order = {
  id: string;
  status: string;
  status_display: string;
  full_name: string;
  phone: string;
  shipping_address: string;
  total_amount: string;
  created_at: string;
  paid_at: string | null;
  delivered_at: string | null;
  confirmed_by_customer: boolean;
  delivery_condition: string;
  delivery_condition_note: string;
  warranty_expires_at: string | null;
  warranty_active: boolean;
  items: OrderItem[];
  refund: Refund | null;
  delivery_latitude: number | null;
  delivery_longitude: number | null;
  shipped_by_name?: string | null; // NEW
};

const SECTION_ORDER = ["refund_requested", "pending", "paid", "processing", "shipped", "delivered", "canceled", "refunded"];
const SECTION_META: Record<string, { label: string }> = {
  refund_requested: { label: "Refund Requested" },
  pending: { label: "Pending Payment" },
  paid: { label: "Paid" },
  processing: { label: "Packed / Ready" },
  shipped: { label: "In Transit" },
  delivered: { label: "Delivered" },
  canceled: { label: "Canceled" },
  refunded: { label: "Refunded" },
};

export default function ManageOrders() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState<Order[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [activeSection, setActiveSection] = useState<string>("paid"); // Default to paid for shippers
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [chatRefundId, setChatRefundId] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/store/manage/orders/", { params: { status: "all", q } });
      setOrders(data);
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not load orders.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const search = (e: React.FormEvent) => { e.preventDefault(); load(); };

  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const grouped = useMemo(() => {
    const g: Record<string, Order[]> = {};
    SECTION_ORDER.forEach((s) => (g[s] = []));
    
    orders.forEach((o) => {
      if (o.status === "paid" && o.paid_at && new Date(o.paid_at) < twentyFourHoursAgo) {
        if (!g["urgent_shipping"]) g["urgent_shipping"] = [];
        g["urgent_shipping"].push(o);
      } else {
        if (!g[o.status]) g[o.status] = [];
        g[o.status].push(o);
      }
    });
    return g;
  }, [orders]);

  const visibleOrders = activeSection === "all" ? orders : grouped[activeSection] || [];
  const activeLabel = activeSection === "all" ? "All orders" : activeSection === "urgent_shipping" ? "Urgent: Paid > 24h ago" : SECTION_META[activeSection]?.label;

  return (
    <div className="w-full text-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 gap-2">
        <h5 className="text-lg font-bold">Customer Orders (Shipper Hub)</h5>
        <button onClick={load} className="border rounded px-3 py-1.5 text-xs hover:bg-gray-100 dark:hover:bg-gray-800 dark:border-gray-700 flex items-center justify-center gap-1 transition-colors">
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      <form onSubmit={search} className="mb-4 max-w-md">
        <div className="relative">
          <Search className="absolute left-3 top-2 w-4 h-4 text-gray-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by customer email…" className="w-full border rounded-lg pl-9 pr-3 py-1.5 text-sm bg-white dark:bg-gray-800 dark:border-gray-700 outline-none focus:ring-1 focus:ring-blue-500" />
        </div>
      </form>

      {err && <p className="text-red-600 text-xs mb-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded px-3 py-2">{err}</p>}

      {loading ? (
        <p className="text-gray-500 text-sm animate-pulse">Loading orders...</p>
      ) : orders.length === 0 ? (
        <p className="text-gray-500 text-sm text-center py-10">No orders found.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 mb-4 overflow-x-auto pb-2 scrollbar-hide">
            <button onClick={() => setActiveSection("all")} className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${activeSection === "all" ? "bg-blue-600 text-white shadow-md" : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300"}`}>
              All ({orders.length})
            </button>
            
            {grouped["urgent_shipping"]?.length > 0 && (
              <button onClick={() => setActiveSection("urgent_shipping")} className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors flex items-center gap-1 whitespace-nowrap ${activeSection === "urgent_shipping" ? "bg-red-600 text-white shadow-md" : "bg-red-100 text-red-700 hover:bg-red-200 dark:bg-red-900/30"}`}>
                <AlertTriangle size={12} /> Overdue Shipping ({grouped["urgent_shipping"].length})
              </button>
            )}

            {SECTION_ORDER.map((sectionKey) => {
              const count = grouped[sectionKey]?.length || 0;
              if (count === 0 && sectionKey !== "paid") return null;
              return (
                <button key={sectionKey} onClick={() => setActiveSection(sectionKey)} className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${activeSection === sectionKey ? "bg-blue-600 text-white shadow-md" : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300"}`}>
                  {SECTION_META[sectionKey].label} ({count})
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 mb-2">
            <h5 className="text-base font-bold">{activeLabel}</h5>
            <span className="text-xs bg-gray-200 dark:bg-gray-800 text-gray-600 dark:text-gray-400 px-2 py-0.5 rounded-full">{visibleOrders.length}</span>
          </div>

          <div className="border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden shadow-sm bg-white dark:bg-gray-900">
            <div className="hidden xl:grid grid-cols-[30px_90px_1.2fr_1.5fr_100px_100px_90px_100px] items-center bg-gray-50 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 text-[10px] uppercase tracking-wider text-gray-500 font-semibold px-2 py-2">
              <div></div>
              <div>Order</div>
              <div>Customer</div>
              <div>Location (Map)</div>
              <div>Created</div>
              <div>Paid</div>
              <div className="text-right">Total</div>
              <div>Status</div>
            </div>

            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              {visibleOrders.map((o) => (
                <button key={o.id} onClick={() => setSelectedOrder(o)} className="w-full grid grid-cols-[30px_1fr_auto] xl:grid-cols-[30px_90px_1.2fr_1.5fr_100px_100px_90px_100px] items-center text-left hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                  <div className="px-2 py-3 flex items-center justify-center">
                    <ChevronRight className="w-4 h-4 text-gray-400" />
                  </div>
                  <div className="px-2 py-3 font-mono text-xs text-gray-700 dark:text-gray-300">#{o.id.slice(0, 8)}</div>
                  <div className="px-2 py-3 truncate">
                    <span className="font-medium text-gray-900 dark:text-gray-100">{o.full_name}</span>
                    <span className="xl:hidden text-xs text-gray-500 block">{o.total_amount} ETB · {o.items.length} items</span>
                  </div>
                  <div className="hidden xl:block px-2 py-3 text-xs text-gray-600 dark:text-gray-400 truncate">
                    <span className="inline-flex items-center gap-1 max-w-full bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded-md">
                      <MapPin size={12} className="text-blue-500 shrink-0" />
                      <span className="truncate">{o.shipping_address}</span>
                    </span>
                  </div>
                  <div className="hidden xl:block px-2 py-3 text-xs text-gray-500">{new Date(o.created_at).toLocaleDateString()}</div>
                  <div className="hidden xl:block px-2 py-3 text-xs">{o.paid_at ? <span className="text-emerald-600 font-medium">{new Date(o.paid_at).toLocaleDateString()}</span> : <span className="text-gray-400">—</span>}</div>
                  <div className="hidden xl:block px-2 py-3 text-right font-mono text-xs">{o.total_amount}</div>
                  <div className="px-2 py-3 flex flex-col items-start gap-1">
                    <StatusPill status={o.status} label={o.status_display} />
                    {o.warranty_active && <span className="text-[9px] text-emerald-600 flex items-center gap-0.5"><ShieldCheck size={10}/> Warranty</span>}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {selectedOrder && (
        <OrderModal 
          order={selectedOrder} 
          onClose={() => setSelectedOrder(null)} 
          onReviewRefund={() => navigate("/staff/refunds")} 
          onOpenChat={(refundId) => setChatRefundId(refundId)}
          onRefresh={load}
        />
      )}

      {chatRefundId !== null && (
        <RefundChat refundId={chatRefundId} onClose={() => { setChatRefundId(null); setSelectedOrder(null); load(); }} />
      )}
    </div>
  );
}

// ---------------------------------------------------------
// UPDATED MODAL WITH EMBEDDED SCANNER
// ---------------------------------------------------------
function OrderModal({ order, onClose, onReviewRefund, onOpenChat, onRefresh }: { 
  order: Order; 
  onClose: () => void; 
  onReviewRefund: () => void; 
  onOpenChat: (refundId: number) => void;
  onRefresh: () => void;
}) {
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  const [scanSuccess, setScanSuccess] = useState(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { 
      window.removeEventListener("keydown", onKey); 
      document.body.style.overflow = ""; 
      if (scannerRef.current) stopCamera();
    };
  }, [onClose]);

  const startCamera = () => {
    setScanError("");
    setIsScanning(true);
    
    // Slight delay to allow React to render <div id="reader">
    setTimeout(async () => {
      try {
        const html5QrCode = new Html5Qrcode("reader");
        scannerRef.current = html5QrCode;

        await html5QrCode.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 200, height: 200 } },
          (decodedText) => {
            stopCamera();
            verifyOrder(decodedText);
          },
          () => {} // ignore frame errors
        );
      } catch (err: any) {
        setScanError("Could not access camera. Please allow permissions.");
        setIsScanning(false);
      }
    }, 300);
  };

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch (e) {
        console.error(e);
      }
      setIsScanning(false);
    }
  };

  const verifyOrder = async (scannedId: string) => {
    setScanError("");
    // Strip asterisks if the old barcode is scanned, though QR won't have them
    const cleanId = scannedId.replace(/\*/g, "").trim();

    if (cleanId !== order.id) {
      setScanError(`Scanned code does not match this order (#${order.id.slice(0,8)}).`);
      return;
    }

    try {
      await api.post("/store/manage/orders/scan/", { order_id: cleanId });
      setScanSuccess(true);
      setTimeout(() => {
        onRefresh(); // Reload orders list in background
        onClose();   // Close modal
      }, 2000); // Let user see success screen for 2 seconds
    } catch (err: any) {
      setScanError(err.response?.data?.error || "Failed to verify order.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white dark:bg-gray-900 w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-xl shadow-2xl border border-gray-200 dark:border-gray-800" onClick={(e) => e.stopPropagation()}>
        
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-800 sticky top-0 bg-white/90 dark:bg-gray-900/90 backdrop-blur z-10">
          <div>
            <h5 className="text-lg font-bold text-gray-900 dark:text-white">Order #{order.id.slice(0, 8)}</h5>
            <p className="text-xs text-gray-500">{new Date(order.created_at).toLocaleString()}</p>
          </div>
          <div className="flex items-center gap-3">
            <StatusPill status={order.status} label={order.status_display} />
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 transition-colors"><X className="w-5 h-5" /></button>
          </div>
        </div>

        <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-6 text-sm">
          
          <div className="space-y-6">
            <section className="bg-gray-50 dark:bg-gray-800/50 p-4 rounded-xl border border-gray-100 dark:border-gray-800">
              <h3 className="text-xs uppercase tracking-wider text-gray-500 font-semibold mb-3 flex items-center gap-2"><MapPin size={14}/> Delivery Location</h3>
              <p className="text-sm font-medium text-gray-900 dark:text-gray-100 mb-1">{order.full_name}</p>
              <p className="text-xs text-gray-600 dark:text-gray-400 mb-3">{order.phone}</p>
              <p className="text-sm text-gray-800 dark:text-gray-200 font-semibold mb-4 bg-white dark:bg-gray-900 p-2.5 rounded-lg border border-gray-200 dark:border-gray-700">{order.shipping_address}</p>
              
              {order.delivery_latitude && order.delivery_longitude ? (
                <div className="h-[250px] w-full rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 relative z-0">
                  <MapContainer center={[order.delivery_latitude, order.delivery_longitude]} zoom={15} className="h-full w-full">
                    <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                    <Marker position={[order.delivery_latitude, order.delivery_longitude]}>
                      <Popup>{order.full_name}'s delivery location</Popup>
                    </Marker>
                  </MapContainer>
                </div>
              ) : (
                <div className="h-[100px] bg-gray-100 dark:bg-gray-800 rounded-lg flex items-center justify-center text-xs text-gray-500 border border-dashed border-gray-300 dark:border-gray-700">
                  No exact map coordinates provided.
                </div>
              )}
            </section>

            <section>
              <h3 className="text-xs uppercase tracking-wider text-gray-500 font-semibold mb-2 flex items-center gap-2"><Clock size={14}/> Timeline</h3>
              <div className="space-y-1.5 text-xs text-gray-600 dark:text-gray-400">
                <p><b className="text-gray-900 dark:text-gray-200">Created:</b> {new Date(order.created_at).toLocaleString()}</p>
                {order.paid_at && <p><b className="text-emerald-600">Paid:</b> {new Date(order.paid_at).toLocaleString()}</p>}
                {order.delivered_at && <p><b className="text-blue-600">Delivered:</b> {new Date(order.delivered_at).toLocaleString()}</p>}
                {order.shipped_by_name && <p><b className="text-indigo-600">Shipped By:</b> {order.shipped_by_name}</p>}
              </div>
            </section>
          </div>

          <div className="space-y-6">
            <section>
              <h3 className="text-xs uppercase tracking-wider text-gray-500 font-semibold mb-2">Items ({order.items.length})</h3>
              <div className="border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden bg-white dark:bg-gray-900">
                {order.items.map((it) => (
                  <div key={it.id} className="flex justify-between items-center px-4 py-3 border-b border-gray-100 dark:border-gray-800 last:border-0 text-xs">
                    <div className="min-w-0 pr-4">
                      <p className="font-semibold text-gray-900 dark:text-gray-100 truncate">{it.product_name}</p>
                      <p className="text-gray-500 mt-0.5">{it.quantity} × {it.unit_price} ETB</p>
                    </div>
                    <span className="font-mono font-medium text-gray-700 dark:text-gray-300">{it.subtotal} ETB</span>
                  </div>
                ))}
                <div className="flex justify-between items-center px-4 py-3 bg-gray-50 dark:bg-gray-800/50 text-sm font-bold border-t border-gray-200 dark:border-gray-800">
                  <span>Total</span>
                  <span className="text-blue-600 dark:text-blue-400">{order.total_amount} ETB</span>
                </div>
              </div>
            </section>

            {/* SCANNER SECTION FOR PAID/PROCESSING ORDERS */}
            {(order.status === "paid" || order.status === "processing") && (
              <section className="border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/20 rounded-xl p-4 space-y-4 shadow-sm">
                <div className="flex items-start gap-3">
                  <ScanLine className="w-6 h-6 text-indigo-600 shrink-0" />
                  <div>
                    <h3 className="text-sm font-bold text-indigo-900 dark:text-indigo-300">Shipper Verification</h3>
                    <p className="text-xs text-indigo-700 dark:text-indigo-400 mt-1">I am taking this order. Scan the barcode on the package to confirm pickup.</p>
                  </div>
                </div>

                {scanSuccess ? (
                  <div className="flex flex-col items-center justify-center p-6 bg-white dark:bg-gray-900 rounded-lg border border-green-200 shadow-inner animate-in fade-in zoom-in duration-300">
                    <CheckCircle2 className="w-12 h-12 text-green-500 mb-2" />
                    <p className="text-green-700 font-bold text-lg">Order Verified!</p>
                    <p className="text-xs text-green-600 mt-1">Status updated to Shipped. Closing...</p>
                  </div>
                ) : (
                  <>
                    {scanError && (
                      <div className="p-3 bg-red-100 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-lg flex items-start gap-2 text-red-700 dark:text-red-400 text-xs">
                        <AlertTriangle size={16} className="shrink-0" />
                        <p>{scanError}</p>
                      </div>
                    )}

                    {isScanning ? (
                      <div className="rounded-xl overflow-hidden border-2 border-indigo-500 bg-black relative">
                        <div id="reader" className="w-full"></div>
                        <button onClick={stopCamera} className="absolute top-2 right-2 bg-red-600 text-white px-3 py-1 rounded text-xs font-bold shadow-lg z-10">
                          Cancel Scan
                        </button>
                      </div>
                    ) : (
                      <button 
                        onClick={startCamera}
                        className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-3 rounded-lg font-bold shadow-md transition-colors"
                      >
                        <Camera size={20} /> Open Camera to Scan
                      </button>
                    )}
                  </>
                )}
              </section>
            )}

            {order.status === "refund_requested" && order.refund && (
              <section className="border border-orange-200 dark:border-orange-900 bg-orange-50 dark:bg-orange-950/20 rounded-xl p-4 space-y-3">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-5 h-5 text-orange-500 shrink-0" />
                  <div>
                    <p className="text-sm font-bold text-orange-800 dark:text-orange-300">Refund Requested</p>
                    <p className="text-xs text-orange-700 dark:text-orange-400 mt-1"><b>Reason:</b> {order.refund.reason}</p>
                  </div>
                </div>
                <div className="flex gap-2 pt-2">
                  {order.refund.has_chat && (
                    <button onClick={() => onOpenChat(order.refund!.id)} className={`flex-1 text-xs px-3 py-2 rounded-lg font-medium flex items-center justify-center gap-1.5 transition-colors ${order.refund.chat_status === "queued" ? "bg-amber-500 text-white hover:bg-amber-600" : "bg-blue-600 text-white hover:bg-blue-700"}`}>
                      <MessageSquare size={14} /> {order.refund.chat_status === "queued" ? "Claim Chat" : "Open Chat"}
                    </button>
                  )}
                  <button onClick={onReviewRefund} className="flex-1 text-xs px-3 py-2 rounded-lg font-medium border border-orange-300 text-orange-700 hover:bg-orange-100 dark:border-orange-700 dark:text-orange-300 dark:hover:bg-orange-900/50 transition-colors">
                    Review Refund
                  </button>
                </div>
              </section>
            )}

            {order.confirmed_by_customer && (
              <section className={`p-4 rounded-xl border ${order.delivery_condition === "ok" ? "bg-emerald-50 border-emerald-200 dark:bg-emerald-950/20 dark:border-emerald-900 text-emerald-800" : "bg-amber-50 border-amber-200 dark:bg-amber-950/20 dark:border-amber-900 text-amber-800"}`}>
                <p className="text-sm font-bold flex items-center gap-1.5">
                  {order.delivery_condition === "ok" ? <ShieldCheck size={16} /> : <ShieldAlert size={16} />}
                  {order.delivery_condition === "ok" ? "Delivered Successfully" : "Delivered Damaged"}
                </p>
                {order.delivery_condition_note && <p className="text-xs mt-2 opacity-90"><b>Note:</b> {order.delivery_condition_note}</p>}
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function StatusPill({ status, label }: { status: string; label: string }) {
  const colors: Record<string, string> = {
    pending: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400",
    paid: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400",
    processing: "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400",
    shipped: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-400",
    delivered: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
    canceled: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400",
    refund_requested: "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400",
    refunded: "bg-gray-200 text-gray-800 dark:bg-gray-800 dark:text-gray-300",
  };
  return <span className={`text-[10px] px-2.5 py-1 rounded-full font-bold uppercase tracking-wider ${colors[status] || "bg-gray-100 text-gray-800"}`}>{label}</span>;
}