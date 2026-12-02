import { useState, useEffect } from "react";
import { locationsApi } from "../../../api/locationsApi";
import ZoneMap from "../../../components/map/ZoneMap";
import { MapPin, Trash2, Navigation, PlusCircle, PenTool, Power, PowerOff } from "lucide-react";

export default function DeliveryZonesPage() {
  const [zones, setZones] = useState<any[]>([]);
  const [drawnGeometry, setDrawnGeometry] = useState<any>(null);

  const [name, setName] = useState("");
  const [fee, setFee] = useState(50);
  const [isExclusion, setIsExclusion] = useState(false);
  
  const [stations, setStations] = useState<{ name: string, lat: number, lng: number }[]>([]);
  const [currentStationName, setCurrentStationName] = useState("");
  const [currentStationPos, setCurrentStationPos] = useState<{ lat: number, lng: number } | null>(null);

  const [mode, setMode] = useState<"draw" | "station">("draw");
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

  const handleAddStation = () => {
    if (!currentStationName || !currentStationPos) {
      return alert("Please drop a pin on the map and give the station a name.");
    }
    setStations([...stations, { 
      name: currentStationName, 
      lat: currentStationPos.lat, 
      lng: currentStationPos.lng 
    }]);
    setCurrentStationName("");
    setCurrentStationPos(null);
  };

  const handleRemoveStation = (index: number) => {
    setStations(stations.filter((_, i) => i !== index));
  };

  const handleSaveZone = async () => {
    if (!drawnGeometry || !name) return alert("Please provide a name and draw a shape on the map.");
    if (!isExclusion && stations.length === 0) {
        return alert("Please add at least one pickup station to the area before saving.");
    }

    setLoading(true);
    try {
      await locationsApi.createZone({
        name,
        geometry: drawnGeometry,
        delivery_fee: fee,
        is_exclusion: isExclusion,
        priority: isExclusion ? 100 : 10,
        stations: isExclusion ? [] : stations,
      });
      
      setName("");
      setDrawnGeometry(null);
      setIsExclusion(false);
      setFee(50);
      setStations([]);
      setCurrentStationName("");
      setCurrentStationPos(null);
      setMode("draw"); 
      fetchZones(); 
    } catch (error: any) {
      console.error("Backend Error Details:", error.response?.data);
      const errMsg = error.response?.data?.geometry?.[0] || error.response?.data?.error || "Check the browser console for the exact error.";
      alert(`Error saving zone: ${errMsg}`);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleActive = async (zone: any) => {
    try {
      await locationsApi.updateZone(zone.id, { is_active: !zone.is_active });
      fetchZones(); // Refresh list
    } catch (error) {
      alert("Failed to update zone status.");
    }
  };

  const canSave = Boolean(drawnGeometry && name && !loading);

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto">
      <div className="mb-6 flex justify-between items-end">
        <div>
          <h5 className="text-lg md:text-xl font-bold flex items-center gap-2">
            <MapPin className="w-6 h-6 text-blue-600" />
            Delivery Zones & Pickup Stations
          </h5>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* MAP COLUMN */}
        <div className="lg:col-span-2 relative z-0 flex flex-col gap-4">
          <ZoneMap 
            existingZones={zones.filter(z => z.is_active)} 
            onZoneDrawn={setDrawnGeometry} 
            stations={stations}
            setStations={setStations}
            currentStationPos={currentStationPos}
            setCurrentStationPos={setCurrentStationPos}
            mode={mode} 
          />
          
          {/* ACTIVE ZONES LIST (Under Map) */}
          <div className="bg-white dark:bg-gray-900 p-4 rounded-xl shadow-sm border border-gray-200 dark:border-gray-800">
            <h3 className="font-semibold text-gray-900 dark:text-white mb-3 flex items-center justify-between">
              <span>Manage Existing Zones</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {zones.map((z) => (
                <div key={z.id} className={`p-3 rounded-lg border flex flex-col gap-2 ${z.is_active ? 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700' : 'bg-gray-100 dark:bg-gray-800/50 border-gray-200 border-dashed opacity-75'}`}>
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="font-bold text-sm text-gray-900 dark:text-white flex items-center gap-1.5">
                        {z.is_exclusion ? <span className="text-red-500">🚫</span> : <MapPin size={14} className="text-blue-500"/>} 
                        {z.name}
                      </p>
                      <p className="text-xs text-gray-500">Fee: {z.delivery_fee} ETB</p>
                    </div>
                    
                    <div className="flex gap-1">
                      <button onClick={() => handleToggleActive(z)} className={`p-1.5 rounded-md ${z.is_active ? 'text-emerald-600 hover:bg-emerald-50' : 'text-gray-400 hover:bg-gray-200'}`} title={z.is_active ? "Deactivate" : "Activate"}>
                        {z.is_active ? <Power size={16} /> : <PowerOff size={16} />}
                      </button>
                      <button onClick={() => locationsApi.deleteZone(z.id).then(fetchZones)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-md" title="Delete">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                  
                  {/* Stations tags */}
                  {!z.is_exclusion && z.stations?.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {z.stations.map((st:any, i:number) => (
                        <span key={i} className="text-[10px] bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full border border-blue-100">
                          {st.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* CONFIG COLUMN */}
        <div className="bg-white dark:bg-gray-900 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-gray-800 h-fit">
          
          <div className="flex p-1 bg-gray-100 dark:bg-gray-800 rounded-lg mb-5">
            <button
              onClick={() => setMode("draw")}
              className={`flex-1 py-2 text-sm font-medium rounded-md flex items-center justify-center gap-2 transition-all ${
                mode === "draw" ? "bg-white dark:bg-gray-700 shadow-sm text-blue-600" : "text-gray-500 hover:text-gray-700"
              }`}
            >
              <PenTool size={16} /> 1. Draw Area
            </button>
            <button
              onClick={() => setMode("station")}
              disabled={isExclusion} 
              className={`flex-1 py-2 text-sm font-medium rounded-md flex items-center justify-center gap-2 transition-all ${
                isExclusion ? "opacity-50 cursor-not-allowed" : ""
              } ${
                mode === "station" ? "bg-white dark:bg-gray-700 shadow-sm text-emerald-600" : "text-gray-500 hover:text-gray-700"
              }`}
            >
              <Navigation size={16} /> 2. Add Stations
            </button>
          </div>

          {mode === "draw" ? (
            <div className="space-y-5 animate-in fade-in">
              <p className="text-sm text-gray-500 mb-2">Click the <b>⬟ Polygon icon</b> (top right of map) and draw the coverage area.</p>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Zone Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Bole Sub-City"
                  className="w-full border border-gray-300 dark:border-gray-700 rounded-lg p-2.5 bg-gray-50 dark:bg-gray-800"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Delivery Fee (ETB)</label>
                <input
                  type="number"
                  value={fee}
                  onChange={(e) => setFee(Number(e.target.value))}
                  className="w-full border border-gray-300 dark:border-gray-700 rounded-lg p-2.5 bg-gray-50 dark:bg-gray-800"
                />
              </div>

              <div className="flex items-start gap-3 p-3 bg-red-50 dark:bg-red-950/20 rounded-lg border border-red-100 dark:border-red-900/50">
                <input
                  type="checkbox"
                  checked={isExclusion}
                  onChange={(e) => {
                    setIsExclusion(e.target.checked);
                    if (e.target.checked) setMode("draw"); 
                  }}
                  id="exclusion"
                  className="mt-1 w-4 h-4 text-red-600 rounded"
                />
                <div>
                  <label htmlFor="exclusion" className="text-sm font-semibold text-red-700 dark:text-red-400 cursor-pointer">
                    Block this area
                  </label>
                  <p className="text-xs text-red-600/80 mt-0.5">Prevent delivery in this shape.</p>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-5 animate-in fade-in">
              {!drawnGeometry ? (
                 <div className="p-4 bg-amber-50 text-amber-700 text-sm rounded-lg border border-amber-200">
                   ⚠️ You must draw an area first before adding stations.
                 </div>
              ) : (
                <>
                  <p className="text-sm text-gray-500 mb-2">Click anywhere on the map to drop a pin.</p>
                  
                  <div className="space-y-3 bg-gray-50 dark:bg-gray-800/50 p-3 rounded-lg border border-gray-200 dark:border-gray-700">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Station Name</label>
                      <input 
                        type="text" 
                        value={currentStationName} 
                        onChange={(e) => setCurrentStationName(e.target.value)}
                        placeholder="e.g. Bole Medhanialem Church"
                        className="w-full border border-gray-300 dark:border-gray-600 rounded-lg p-2 text-sm bg-white dark:bg-gray-800"
                      />
                    </div>
                    
                    <div className="flex gap-2 text-xs text-gray-600 dark:text-gray-400">
                      <MapPin size={16} className="text-blue-500 shrink-0" />
                      {currentStationPos ? `Pin set at: ${currentStationPos.lat.toFixed(4)}, ${currentStationPos.lng.toFixed(4)}` : "Click the map to drop a station pin."}
                    </div>

                    <button
                      onClick={handleAddStation}
                      disabled={!currentStationName || !currentStationPos}
                      className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      <PlusCircle size={16} /> Add Station
                    </button>
                  </div>

                  {stations.length > 0 && (
                    <div className="mt-3 space-y-2">
                      <h4 className="text-xs font-semibold text-gray-500 uppercase">Added Stations ({stations.length})</h4>
                      {stations.map((st, i) => (
                        <div key={i} className="flex justify-between items-center text-sm p-2 bg-blue-50 dark:bg-blue-900/20 rounded border border-blue-100 dark:border-blue-900/50">
                          <div className="flex items-center gap-2 truncate">
                            <Navigation size={14} className="text-blue-500 shrink-0" />
                            <span className="font-medium text-blue-900 dark:text-blue-200 truncate">{st.name}</span>
                          </div>
                          <button onClick={() => handleRemoveStation(i)} className="text-red-500 hover:text-red-700 p-1">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <hr className="my-6 border-gray-200 dark:border-gray-800" />

          <button
            onClick={handleSaveZone}
            disabled={!canSave}
            className={`w-full py-2.5 mt-2 rounded-lg font-medium transition-all ${
              canSave
                ? "bg-blue-600 hover:bg-blue-700 text-white shadow-md shadow-blue-500/20"
                : "bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-500 cursor-not-allowed"
            }`}
          >
            {loading ? "Saving..." : "Save Zone"}
          </button>
          
        </div>
      </div>
    </div>
  );
}