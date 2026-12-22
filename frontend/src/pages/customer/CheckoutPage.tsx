import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import api from "../../api/axios";
import { useAuth } from "../../context/AuthContext";
import { useCart } from "../../hooks/useCart";
import CheckoutMapPicker from "../../components/map/CheckoutMapPicker";
import { locationsApi } from "../../api/locationsApi";
import { MapPin, CheckCircle2, XCircle, Loader2, Navigation, ShieldAlert, MapPinned } from "lucide-react";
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

  const [pinPosition, setPinPosition] = useState<L.LatLng | null>(null);
  const [activeZones, setActiveZones] = useState<any[]>([]);
  const [blockedZones, setBlockedZones] = useState<any[]>([]);
  const [deliveryCheck, setDeliveryCheck] = useState<{ deliverable: boolean; reason?: string; fee?: number; zone?: string; isBlocked?: boolean } | null>(null);
  const [checkingLocation, setCheckingLocation] = useState(false);

  // Stations state
  const [allStations, setAllStations] = useState<any[]>([]);
  const [availableStations, setAvailableStations] = useState<any[]>([]);
  const [selectedStation, setSelectedStation] = useState<any>(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState("");

  // Fetch Zones and extract stations immediately
  useEffect(() => {
    api.get("/locations/public-zones/")
      .then((res) => {
        let active: any[] = [];
        let blocked: any[] = [];

        if (Array.isArray(res.data)) {
          active = res.data.filter((z: any) => z.status !== "blocked");
          blocked = res.data.filter((z: any) => z.status === "blocked");
        } else {
          active = res.data.active || [];
          blocked = res.data.blocked || [];
        }

        setActiveZones(active);
        setBlockedZones(blocked);

        // Extract all stations from all active zones
        const extractedStations: any[] = [];
        active.forEach((zone: any) => {
          if (zone.stations && Array.isArray(zone.stations)) {
            zone.stations.forEach((st: any) => {
              const lat = st.lat || st.latitude;
              const lng = st.lng || st.longitude;
              if (lat && lng) {
                extractedStations.push({
                  ...st,
                  latitude: Number(lat),
                  longitude: Number(lng),
                  zoneName: zone.name,
                  zoneFee: zone.fee,
                });
              }
            });
          }
        });
        setAllStations(extractedStations);
        setAvailableStations(extractedStations);
      })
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

  // Handle pin drop to verify location and filter stations
  useEffect(() => {
    if (!pinPosition) return;

    const verifyLocation = async () => {
      setCheckingLocation(true);
      setSelectedStation(null);
      setDeliveryCheck(null);

      try {
        const checkRes = await locationsApi.checkDeliverability("", pinPosition.lat, pinPosition.lng);

        if (!checkRes.deliverable && checkRes.reason?.toLowerCase().includes("blocked")) {
          setDeliveryCheck({ deliverable: false, isBlocked: true, reason: checkRes.reason });
          setAvailableStations([]);
        } else {
          setDeliveryCheck(checkRes);
          if (checkRes.deliverable && checkRes.zone) {
            // Filter stations to only show those in the matched zone
            const zoneStations = allStations.filter((st) => st.zoneName === checkRes.zone);
            setAvailableStations(zoneStations);
          } else if (!checkRes.deliverable) {
            setAvailableStations([]);
          }
        }
      } catch (error) {
        setDeliveryCheck({ deliverable: false, reason: "Failed to verify location." });
        setAvailableStations([]);
      } finally {
        setCheckingLocation(false);
      }
    };

    const timer = setTimeout(verifyLocation, 800);
    return () => clearTimeout(timer);
  }, [pinPosition, allStations]);

  // Calculate fee based on selection (safe fallback)
  const selectedZone = selectedStation
    ? activeZones.find((z) => z.name === selectedStation.zoneName)
    : null;

  // Use nullish coalescing so a legitimate 0 fee is preserved
  const stationFee = Number(deliveryCheck?.fee ?? selectedZone?.fee ?? selectedStation?.zoneFee ?? 0);
  const cartSubtotal = Number(cart.total) || 0;
  const isLocationValid = selectedStation !== null;
  const grandTotal = cartSubtotal + (isLocationValid ? stationFee : 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      sessionStorage.setItem("checkout_guest_redirect", "true");
      navigate("/?auth=login");
      return;
    }

    // Only require a selected station
    if (!selectedStation) {
      setErr("Please select a pickup station to continue.");
      return;
    }

    setErr("");
    setSubmitting(true);

    try {
      // Use the dropped pin if available, otherwise fallback to the station's coordinates
      const finalLat = pinPosition ? pinPosition.lat : selectedStation.latitude;
      const finalLng = pinPosition ? pinPosition.lng : selectedStation.longitude;

      const payload = {
        ...form,
        shipping_address: `Pickup Station: ${selectedStation.name}`,
        latitude: finalLat,
        longitude: finalLng,
        // ✅ Send station fee and totals to backend
        station_fee: stationFee,
        zone: selectedStation.zoneName,
        subtotal: cartSubtotal,
        total: grandTotal,
      };

      const { data } = await api.post("/store/orders/create/", payload);
      window.location.href = data.checkout_url;
    } catch (e: any) {
      const backendError = e.response?.data?.error || e.response?.data?.message || e.response?.data;
      setErr(
        typeof backendError === "object"
          ? backendError.message || JSON.stringify(backendError)
          : backendError || t("checkout.error")
      );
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

  return (
    <div className="p-4 max-w-5xl mx-auto">
      <h4 className="text-xl font-bold mb-4">{t("checkout.title")}</h4>

      <div className="grid grid-cols-1 md:grid-cols-[1fr_350px] gap-6">
        <form onSubmit={submit} className="space-y-4">
          {err && (
            <p className="text-red-600 text-xs bg-red-50 border border-red-200 rounded p-2">
              {err}
            </p>
          )}

          {!user && (
            <div className="bg-blue-50 text-blue-700 text-sm p-3 rounded border border-blue-200">
              Please sign in to complete your order. Your cart is saved.
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field
              label={t("checkout.full_name")}
              value={form.full_name}
              onChange={(v) => setForm({ ...form, full_name: v })}
              required
            />
            <Field
              label={t("checkout.phone")}
              value={form.phone}
              onChange={(v) => setForm({ ...form, phone: v })}
              required
            />
          </div>

          <div className="border border-gray-200 dark:border-gray-800 rounded-xl p-4 bg-white dark:bg-gray-900 shadow-sm">
            <label className="block mb-2 font-medium text-sm text-gray-700 dark:text-gray-300 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-blue-600" />
              Select Pickup Station
            </label>
            <p className="text-xs text-gray-500 mb-3">
              Click a station below to view it on the map, or drop a pin inside a{" "}
              <span className="text-blue-600 font-bold">Blue Zone</span> to filter.
            </p>

            <CheckoutMapPicker
              position={pinPosition}
              setPosition={setPinPosition}
              zones={activeZones}
              blockedZones={blockedZones}
              stations={availableStations}
              selectedStation={selectedStation}
              onSelectStation={setSelectedStation}
            />

            {/* LIST OF STATIONS - Always visible if available */}
            {availableStations.length > 0 && (
              <div className="mt-4">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 mb-2">
                  Available Stations
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {availableStations.map((st, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectedStation(st)}
                      className={`w-full flex items-start gap-3 p-3 rounded-lg text-left border transition-all ${
                        selectedStation?.name === st.name
                          ? "bg-green-50 border-green-500 ring-1 ring-green-500 dark:bg-green-900/20"
                          : "bg-white border-gray-200 hover:bg-gray-50 dark:bg-gray-800 dark:border-gray-700 dark:hover:bg-gray-700"
                      }`}
                    >
                      <div className="flex-1">
                        <p
                          className={`font-semibold text-sm flex items-center gap-1.5 ${
                            selectedStation?.name === st.name
                              ? "text-green-700 dark:text-green-400"
                              : "text-gray-900 dark:text-gray-100"
                          }`}
                        >
                          {selectedStation?.name === st.name ? (
                            <MapPinned size={16} className="text-green-600 dark:text-green-400" />
                          ) : (
                            <Navigation size={16} className="text-gray-400" />
                          )}
                          {st.name}
                        </p>
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                          Zone: {st.zoneName}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* MAP VERIFICATION UI */}
            {pinPosition && (
              <div className="mt-4 pt-4 border-t border-gray-100 dark:border-gray-800">
                {checkingLocation ? (
                  <div className="p-3 rounded-lg bg-gray-100 text-gray-600 border border-gray-200 flex items-center gap-2 text-sm dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700">
                    <Loader2 className="w-4 h-4 animate-spin" /> Verifying your pin location...
                  </div>
                ) : deliveryCheck?.isBlocked ? (
                  <div className="p-3 rounded-lg bg-red-100 text-red-900 border border-red-300 flex items-start gap-2 text-sm dark:bg-red-900/30 dark:text-red-200 dark:border-red-800">
                    <ShieldAlert className="w-5 h-5 shrink-0 text-red-600 dark:text-red-400" />
                    <div>
                      <p className="font-bold">Area Restricted</p>
                      <p className="text-xs mt-0.5">
                        {deliveryCheck.reason || "Delivery is not allowed in this specific zone."}
                      </p>
                    </div>
                  </div>
                ) : deliveryCheck?.deliverable ? (
                  <div className="p-3 rounded-lg bg-green-50 border border-green-200 flex items-start gap-2 text-sm text-green-800 dark:bg-green-900/20 dark:border-green-800 dark:text-green-300">
                    <CheckCircle2 className="w-5 h-5 shrink-0 text-green-600 dark:text-green-400" />
                    <div>
                      <p className="font-bold">Location Verified!</p>
                      <p className="text-xs mt-0.5">
                        You are in the <strong>{deliveryCheck?.zone}</strong> zone.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-lg bg-red-50 text-red-800 border border-red-200 flex items-start gap-2 text-sm dark:bg-red-900/20 dark:text-red-300 dark:border-red-800">
                    <XCircle className="w-5 h-5 shrink-0 text-red-600 dark:text-red-400" />
                    <div>
                      <p className="font-semibold">No Pickup Station Here</p>
                      <p className="text-xs mt-0.5">
                        {deliveryCheck?.reason || "We don't have a station covering this area."}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <label className="block">
            <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
              {t("checkout.note")}
            </span>
            <textarea
              rows={2}
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              className="mt-1 w-full border rounded-lg px-3 py-2 text-sm dark:bg-gray-800 dark:border-gray-700 outline-none"
            />
          </label>

          <button
            type="submit"
            disabled={submitting || !isLocationValid}
            className={`w-full h-11 rounded-lg font-semibold text-sm mt-2 transition flex items-center justify-center gap-2 ${
              isLocationValid
                ? "bg-green-600 text-white hover:bg-green-700 shadow-md"
                : "bg-gray-300 text-gray-500 cursor-not-allowed dark:bg-gray-800 dark:text-gray-500"
            }`}
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> {t("checkout.redirecting")}
              </>
            ) : isLocationValid ? (
              `${t("checkout.pay_with_chapa")} — ${grandTotal.toFixed(2)} ETB`
            ) : (
              "Select a station to pay"
            )}
          </button>
        </form>

        <aside className="border border-gray-200 dark:border-gray-800 rounded-xl p-4 bg-white dark:bg-gray-900 h-fit sticky top-4">
          <h2 className="font-semibold text-sm mb-3">{t("checkout.order_summary")}</h2>
          <div className="space-y-2 mb-3">
            {cart.items.map((it: any) => (
              <div key={it.id} className="flex justify-between text-xs">
                <span className="truncate pr-2 text-gray-600 dark:text-gray-400">
                  {it.product_name} × {it.quantity}
                </span>
                <span className="font-medium shrink-0">{Number(it.subtotal).toFixed(2)} ETB</span>
              </div>
            ))}
          </div>

          <div className="border-t pt-3 flex justify-between font-bold text-sm">
            <span>{t("checkout.total")}</span>
            <span>{cartSubtotal.toFixed(2)} ETB</span>
          </div>

          {isLocationValid && (
            <div className="mt-2 pt-2 border-t flex justify-between text-sm text-green-600 font-semibold dark:text-green-400">
              <span>Station Fee</span>
              <span>+{stationFee.toFixed(2)} ETB</span>
            </div>
          )}

          {isLocationValid && (
            <div className="mt-2 pt-2 border-t flex justify-between font-bold text-base">
              <span>Grand Total</span>
              <span>{grandTotal.toFixed(2)} ETB</span>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
}) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{label}</span>
      <input
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full h-10 border rounded-lg px-3 text-sm dark:bg-gray-800 dark:border-gray-700 outline-none focus:ring-1 focus:ring-blue-500"
      />
    </label>
  );
}