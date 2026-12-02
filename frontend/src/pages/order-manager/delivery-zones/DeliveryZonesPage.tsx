import { useState, useEffect } from "react";
import { locationsApi } from "../../../api/locationsApi";
import ZoneMap from "../../../components/map/ZoneMap";
import { MapPin, Trash2, ShieldAlert, CheckCircle2, Navigation } from "lucide-react";

export default function DeliveryZonesPage() {
  const [zones, setZones] = useState<any[]>([]);
  const [drawnGeometry, setDrawnGeometry] = useState<any>(null);

  // Zone Settings State
  const [name, setName] = useState("");
  const [fee, setFee] = useState(50);
  const [isExclusion, setIsExclusion] = useState(false);
  
  // NEW: Station State
  const [stationName, setStationName] = useState("");
  const [stationPos, setStationPos] = useState<{ lat: number, lng: number } | null>(null);

  const [loading, setLoading] = useState(false);

  const fetchZones = async () => {
    try {
      const data = await locationsApi.getZones();
      setZones(data);
    } catch (error) {
      console.error("Failed to load zones", error);
    }
  };

  useEffect(() => {
    fetchZones();
  }, []);

  const handleSaveZone = async () => {
    if (!drawnGeometry || !name) return alert("Please provide a name and draw a shape on the map.");
    if (!isExclusion && (!stationPos || !stationName)) {
        return alert("Please click on the map to place a pickup station and give it a name.");
    }

    setLoading(true);
    try {
      await locationsApi.createZone({
        name,
        geometry: drawnGeometry,
        delivery_fee: fee,
        is_exclusion: isExclusion,
        priority: isExclusion ? 100 : 10,
        // Send station data (only if it's not an exclusion zone)
        station_name: isExclusion ? null : stationName,
        station_latitude: isExclusion ? null : stationPos?.lat,
        station_longitude: isExclusion ? null : stationPos?.lng,
      });
      
      setName("");
      setDrawnGeometry(null);
      setIsExclusion(false);
      setFee(50);
      setStationName("");
      setStationPos(null);
      fetchZones(); 
    } catch (error: any) {
      console.error("Backend Error Details:", error.response?.data);
      const errMsg = error.response?.data?.geometry?.[0] || error.response?.data?.error || "Check the browser console for the exact error.";
      alert(`Error saving zone: ${errMsg}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
          <MapPin className="w-6 h-6 text-blue-600" />
          Delivery Zones & Pickup Stations
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          Draw a shape for an area, then drop a pin to set the physical pickup station for that area.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Map Column */}
        <div className="lg:col-span-2 relative z-0">
          <ZoneMap 
            existingZones={zones} 
            onZoneDrawn={setDrawnGeometry} 
            stationPos={stationPos}
            setStationPos={setStationPos}
          />
          <div className="mt-2 text-sm text-gray-500 dark:text-gray-400 bg-blue-50 dark:bg-blue-900/20 p-3 rounded-lg flex items-start gap-2">
            <Navigation className="w-5 h-5 shrink-0 text-blue-600" />
            <p>
              <strong>Step 1:</strong> Draw the area (Polygon).<br/>
              <strong>Step 2:</strong> Click anywhere on the map to drop the Station Pin.
            </p>
          </div>
        </div>

        {/* Configuration Column */}
        <div className="bg-white dark:bg-gray-900 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-gray-800 h-fit">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-gray-400" />
            Zone Settings
          </h2>

          <div className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Zone Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Bole Sub-City"
                className="w-full border border-gray-300 dark:border-gray-700 rounded-lg p-2.5 bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition-all"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Delivery Fee (ETB)</label>
              <input
                type="number"
                value={fee}
                onChange={(e) => setFee(Number(e.target.value))}
                className="w-full border border-gray-300 dark:border-gray-700 rounded-lg p-2.5 bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition-all"
              />
            </div>

            <div className="flex items-start gap-3 p-3 bg-red-50 dark:bg-red-950/20 rounded-lg border border-red-100 dark:border-red-900/50">
              <input
                type="checkbox"
                checked={isExclusion}
                onChange={(e) => setIsExclusion(e.target.checked)}
                id="exclusion"
                className="mt-1 w-4 h-4 text-red-600 rounded focus:ring-red-500"
              />
              <div>
                <label htmlFor="exclusion" className="text-sm font-semibold text-red-700 dark:text-red-400 cursor-pointer">
                  Block this area
                </label>
                <p className="text-xs text-red-600/80 dark:text-red-400/80 mt-0.5">
                  Check this to prevent delivery in this drawn shape (e.g., a river or unsafe area).
                </p>
              </div>
            </div>

            {/* NEW: STATION DETAILS */}
            {!isExclusion && (
              <div className="pt-5 border-t border-gray-200 dark:border-gray-800">
                <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-3 flex items-center gap-2">
                  <Navigation className="w-4 h-4 text-emerald-500" />
                  Pickup Station Details
                </h3>
                
                <div className="space-y-3">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Station Name</label>
                    <input 
                      type="text" 
                      value={stationName} 
                      onChange={(e) => setStationName(e.target.value)}
                      placeholder="e.g. Bole Medhanialem Church"
                      className="w-full border border-gray-300 dark:border-gray-700 rounded-lg p-2.5 bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                  </div>
                  <div className="flex gap-2 text-xs text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-gray-800 p-2.5 rounded-lg border border-gray-200 dark:border-gray-700">
                    <MapPin size={16} className="text-blue-500 shrink-0" />
                    {stationPos ? `Pin set at: ${stationPos.lat.toFixed(4)}, ${stationPos.lng.toFixed(4)}` : "No pin dropped yet. Click the map to drop the station pin."}
                  </div>
                </div>
              </div>
            )}

            <button
              onClick={handleSaveZone}
              disabled={!drawnGeometry || loading || (!isExclusion && !stationPos)}
              className={`w-full py-2.5 mt-2 rounded-lg font-medium transition-all ${
                drawnGeometry && (isExclusion || stationPos)
                  ? "bg-blue-600 hover:bg-blue-700 text-white shadow-md shadow-blue-500/20"
                  : "bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-500 cursor-not-allowed"
              }`}
            >
              {loading ? "Saving..." : !drawnGeometry ? "Draw a shape on map first" : (!isExclusion && !stationPos) ? "Drop a station pin" : "Save Zone & Station"}
            </button>
          </div>

          <hr className="my-6 border-gray-200 dark:border-gray-800" />

          <h3 className="font-semibold text-gray-900 dark:text-white mb-3 flex items-center justify-between">
            <span>Active Zones</span>
            <span className="bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 py-0.5 px-2 rounded-full text-xs">
              {zones.length}
            </span>
          </h3>

          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {zones.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-gray-400 italic">No zones created yet.</p>
            ) : (
              zones.map((z) => (
                <div key={z.id} className="flex justify-between items-center text-sm p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg border border-gray-100 dark:border-gray-800">
                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex items-center gap-2">
                        {z.is_exclusion ? (
                            <ShieldAlert className="w-4 h-4 text-red-500 shrink-0" />
                        ) : (
                            <MapPin className="w-4 h-4 text-blue-500 shrink-0" />
                        )}
                        <span className="font-medium text-gray-800 dark:text-gray-200 truncate">
                            {z.name}
                            {z.is_exclusion && <span className="text-red-500 text-xs ml-2">(Block)</span>}
                        </span>
                    </div>
                    {!z.is_exclusion && z.station_name && (
                        <span className="text-xs text-gray-500 truncate ml-6 flex items-center gap-1">
                           <Navigation size={10} /> {z.station_name}
                        </span>
                    )}
                  </div>
                  <button
                    onClick={() => locationsApi.deleteZone(z.id).then(fetchZones)}
                    className="text-gray-400 hover:text-red-500 transition-colors p-1"
                    title="Delete Zone"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}