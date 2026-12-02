import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import api from "../../api/axios";
import { useAuth } from "../../context/AuthContext";
import { useCart } from "../../hooks/useCart";
import CheckoutMapPicker from "../../components/map/CheckoutMapPicker";
import { locationsApi } from "../../api/locationsApi";
import { MapPin, CheckCircle2, XCircle, Loader2, Navigation } from "lucide-react";
import L from "leaflet";

export default function CheckoutPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const guestCart = useCart();
  const navigate = useNavigate();

  const [cart, setCart] = useState<any>({ items: [], total: 0 });
  const [form, setForm] = useState({
    full_name: user?.full_name || "",
    phone: user?.phone || "",
    note: "",
  });
  
  // Location states
  const [pinPosition, setPinPosition] = useState<L.LatLng | null>(null);
  const [activeZones, setActiveZones] = useState<any[]>([]);
  const [deliveryCheck, setDeliveryCheck] = useState<{ deliverable: boolean, reason?: string, fee?: number, zone?: string } | null>(null);
  const [checkingLocation, setCheckingLocation] = useState(false);
  
  // NEW: Store the selected pickup station details
  const [selectedStation, setSelectedStation] = useState<{ name: string, lat: number, lng: number } | null>(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState("");

  // 1. Fetch cart and public zones on mount
  useEffect(() => {
    api.get("/locations/public-zones/")
      .then(res => setActiveZones(res.data))
      .catch(() => console.error("Could not load map zones"));

    if (user) {
      api.get("/store/cart/")
        .then(({ data }) => setCart(data))
        .catch(() => setErr("Could not load cart"))
        .finally(() => setLoading(false));
    } else {
      const gItems = guestCart.items.map((i) => ({
        id: `${i.productId}-${i.imageId}`,
        product_name: i.name,
        quantity: i.quantity,
        subtotal: (i.price * i.quantity) / 100,
      }));
      setCart({ items: gItems, total: guestCart.total / 100 });
      setLoading(false);
    }
  }, [user, guestCart.items]);

  // 2. Check deliverability and find the matching station
  useEffect(() => {
    if (!pinPosition) return;

    const verifyLocation = async () => {
      setCheckingLocation(true);
      setSelectedStation(null);
      
      try {
        // A. Ask backend if this lat/lng is inside a delivery zone
        const checkRes = await locationsApi.checkDeliverability(
          "", 
          pinPosition.lat,
          pinPosition.lng
        );
        setDeliveryCheck(checkRes);

        // B. If deliverable, find the station from the zone data
        if (checkRes.deliverable && checkRes.zone) {
           const matchedZone = activeZones.find(z => z.name === checkRes.zone);
           if (matchedZone && matchedZone.station_name) {
             setSelectedStation({
               name: matchedZone.station_name,
               lat: matchedZone.station_latitude,
               lng: matchedZone.station_longitude
             });
           }
        }
      } catch (error) {
        setDeliveryCheck({ deliverable: false, reason: "Failed to verify location." });
      } finally {
        setCheckingLocation(false);
      }
    };
    
    const timer = setTimeout(verifyLocation, 800);
    return () => clearTimeout(timer);
  }, [pinPosition, activeZones]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      sessionStorage.setItem("checkout_guest_redirect", "true");
      navigate("/?auth=login");
      return;
    }

    if (!pinPosition || !deliveryCheck?.deliverable || !selectedStation) {
      setErr("Please select a valid area on the map to find a pickup station.");
      return;
    }

    setErr("");
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        // Save the station name as the shipping address for the manager to see
        shipping_address: `Pickup Station: ${selectedStation.name}`,
        // Send exact coordinates to the backend for audit
        latitude: pinPosition.lat,
        longitude: pinPosition.lng,
      };
      
      const { data } = await api.post("/store/orders/create/", payload);
      window.location.href = data.checkout_url;
    } catch (e: any) {
      const backendError = e.response?.data?.error || e.response?.data?.message || e.response?.data;
      setErr(typeof backendError === "object" ? backendError.message || JSON.stringify(backendError) : backendError || t("checkout.error"));
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center p-6 h-64">
        <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
      </div>
    );
  }
  
  if (!cart.items?.length) {
    return (
      <div className="p-6 text-center">
        <p className="text-gray-500 text-sm mb-3">{t("checkout.empty")}</p>
        <button onClick={() => navigate("/")} className="text-blue-600 hover:underline text-sm">
          {t("checkout.browse_products")}
        </button>
      </div>
    );
  }

  const isLocationValid = deliveryCheck?.deliverable === true && selectedStation !== null;

  return (
    <div className="p-4 max-w-5xl mx-auto">
      <h4 className="text-xl font-bold mb-4">{t("checkout.title")}</h4>

      <div className="grid grid-cols-1 md:grid-cols-[1fr_350px] gap-6">
        <form onSubmit={submit} className="space-y-4">
          {err && <p className="text-red-600 text-xs bg-red-50 border border-red-200 rounded p-2">{err}</p>}
          
          {!user && (
             <div className="bg-blue-50 text-blue-700 text-sm p-3 rounded border border-blue-200">
               Please sign in to complete your order. Your cart is saved.
             </div>
          )}

          <div className="grid grid-cols-2 gap-3">
             <Field label={t("checkout.full_name")} value={form.full_name} onChange={(v) => setForm({ ...form, full_name: v })} required />
             <Field label={t("checkout.phone")} value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} required />
          </div>

          <div className="border border-gray-200 dark:border-gray-800 rounded-xl p-4 bg-white dark:bg-gray-900 shadow-sm">
            <label className="block mb-2 font-medium text-sm text-gray-700 dark:text-gray-300 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-blue-600" />
              Select Your Area to Find a Pickup Station
            </label>
            <p className="text-xs text-gray-500 mb-3">Click inside a blue zone to see where you will pick up your order.</p>
            
            <CheckoutMapPicker 
              position={pinPosition} 
              setPosition={setPinPosition} 
              zones={activeZones} 
            />

            {pinPosition && (
              <div className={`mt-3 p-4 rounded-xl border flex items-start gap-3 text-sm transition-all ${
                checkingLocation ? "bg-gray-100 text-gray-600 border-gray-200" :
                isLocationValid ? "bg-green-50 text-green-800 border-green-200" : 
                "bg-red-50 text-red-800 border-red-200"
              }`}>
                {checkingLocation ? (
                  <>
                    <Loader2 className="w-5 h-5 shrink-0 animate-spin text-gray-500" />
                    <div>
                      <p className="font-semibold text-gray-700">Finding nearest pickup station...</p>
                    </div>
                  </>
                ) : isLocationValid ? (
                  <>
                    <CheckCircle2 className="w-6 h-6 shrink-0 text-green-600" />
                    <div className="w-full">
                      <p className="font-bold text-base text-green-900">Delivery Available!</p>
                      <p className="text-sm mt-1 mb-2">Your order will be delivered to this pickup station:</p>
                      <div className="bg-white/60 dark:bg-black/20 p-3 rounded-lg border border-green-200/50 flex items-start gap-2">
                        <Navigation className="w-5 h-5 text-green-700 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-semibold text-green-900">{selectedStation.name}</p>
                          <p className="text-xs mt-0.5 text-green-700">You will pick up your order from here.</p>
                        </div>
                      </div>
                      <p className="text-xs font-bold mt-3 text-green-800">Station Fee: {deliveryCheck?.fee} ETB</p>
                    </div>
                  </>
                ) : (
                  <>
                    <XCircle className="w-5 h-5 shrink-0 text-red-600" />
                    <div>
                      <p className="font-semibold text-base">No Pickup Station Here</p>
                      <p className="text-xs mt-1 font-medium text-red-700">We don't have a station covering this area.</p>
                      <p className="text-xs mt-0.5">{deliveryCheck?.reason || "Please select a different area on the map."}</p>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <label className="block">
            <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{t("checkout.note")}</span>
            <textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm dark:bg-gray-800 dark:border-gray-700 outline-none" />
          </label>

          <button 
            disabled={submitting || !isLocationValid} 
            className={`w-full h-11 rounded-lg font-semibold text-sm mt-2 transition flex items-center justify-center gap-2 ${
              isLocationValid 
                ? "bg-green-600 text-white hover:bg-green-700" 
                : "bg-gray-300 text-gray-500 cursor-not-allowed"
            }`}
          >
            {submitting ? (
              <><Loader2 className="w-4 h-4 animate-spin" /> {t("checkout.redirecting")}</>
            ) : isLocationValid ? (
              t("checkout.pay_with_chapa")
            ) : (
              "Select a valid area to find a station"
            )}
          </button>
        </form>

        <aside className="border border-gray-200 dark:border-gray-800 rounded-xl p-4 bg-white dark:bg-gray-900 h-fit sticky top-4">
          <h2 className="font-semibold text-sm mb-3">{t("checkout.order_summary")}</h2>
          <div className="space-y-2 mb-3">
            {cart.items.map((it: any) => (
              <div key={it.id} className="flex justify-between text-xs">
                <span className="truncate pr-2 text-gray-600 dark:text-gray-400">{it.product_name} × {it.quantity}</span>
                <span className="font-medium shrink-0">{Number(it.subtotal).toFixed(2)} ETB</span>
              </div>
            ))}
          </div>
          <div className="border-t pt-3 flex justify-between font-bold text-sm">
            <span>{t("checkout.total")}</span>
            <span>{Number(cart.total).toFixed(2)} ETB</span>
          </div>
          {isLocationValid && (
             <div className="mt-2 pt-2 border-t flex justify-between text-sm text-green-600 font-semibold">
               <span>Delivery Fee</span>
               <span>+{deliveryCheck?.fee} ETB</span>
             </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function Field({ label, value, onChange, required = false }: { label: string; value: string; onChange: (v: string) => void; required?: boolean }) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{label}</span>
      <input required={required} value={value} onChange={(e) => onChange(e.target.value)} className="mt-1 w-full h-10 border rounded-lg px-3 text-sm dark:bg-gray-800 dark:border-gray-700 outline-none focus:ring-1 focus:ring-blue-500" />
    </label>
  );
}