import { useState, useEffect } from "react";
import { locationsApi } from "../../../api/locationsApi";
import ZoneMap from "../../../components/map/ZoneMap";
import { 
  MapPin, Trash2, Navigation, PlusCircle, PenTool, Power, PowerOff, 
  Pencil, Move, Crosshair, CheckCircle, XCircle, X 
} from "lucide-react";

export default function DeliveryZonesPage() {
  const [zones, setZones] = useState<any[]>([]);
  const [drawnGeometry, setDrawnGeometry] = useState<any>(null);

  // Creation State
  const [name, setName] = useState("");
  const [fee, setFee] = useState(50);
  const [isExclusion, setIsExclusion] = useState(false);
  const [stations, setStations] = useState<{ name: string, lat: number, lng: number }[]>([]);
  const [currentStationName, setCurrentStationName] = useState("");
  const [currentStationPos, setCurrentStationPos] = useState<{ lat: number, lng: number } | null>(null);

  // Map Control State
  const [mode, setMode] = useState<"draw" | "station">("draw");
  const [focusPos, setFocusPos] = useState<{ lat: number, lng: number } | null>(null); 
  
  // Editing States
  const [editingStation, setEditingStation] = useState<{ zoneId: string, index: number, lat: number, lng: number } | null>(null);
  
  // MODAL EDIT STATE (Replaces the inline panel)
  const [editModal, setEditModal] = useState<{
    type: "zone" | "station";
    zoneId: string;
    stationIndex?: number;
    name: string;
    fee: number;
  } | null>(null);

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

  // --- MAP ACTIONS ---
  const zoomToZone = (zone: any) => {
    if (zone.geometry?.type === "Polygon") {
        const coords = zone.geometry.coordinates[0];
        const lat = coords.reduce((sum: number, c: any) => sum + c[1], 0) / coords.length;
        const lng = coords.reduce((sum: number, c: any) => sum + c[0], 0) / coords.length;
        setFocusPos({ lat, lng });
    }
  };

  const startMovingStation = (zone: any, index: number, st: any) => {
    setEditingStation({ zoneId: zone.id, index, lat: st.lat, lng: st.lng });
    setCurrentStationPos({ lat: st.lat, lng: st.lng });
    setFocusPos({ lat: st.lat, lng: st.lng });
  };

  const saveMovedStation = async () => {
    if (!editingStation || !currentStationPos) return;
    const zone = zones.find(z => z.id === editingStation.zoneId);
    if (!zone) return;

    const updatedStations = [...zone.stations];
    updatedStations[editingStation.index].lat = currentStationPos.lat;
    updatedStations[editingStation.index].lng = currentStationPos.lng;

    try {
        await locationsApi.updateZone(zone.id, { stations: updatedStations });
        setEditingStation(null);
        setCurrentStationPos(null);
        fetchZones();
    } catch (e) {
        alert("Failed to move station.");
    }
  };

  // --- CREATE ACTIONS ---
  const handleAddStation = () => {
    if (!currentStationName || !currentStationPos) {
      return alert("Please drop a pin on the map and give the station a name.");
    }
    setStations([...stations, { name: currentStationName, lat: currentStationPos.lat, lng: currentStationPos.lng }]);
    setCurrentStationName("");
    setCurrentStationPos(null);
  };

  const handleSaveZone = async () => {
    if (!drawnGeometry || !name) return alert("Please provide a name and draw a shape on the map.");
    if (!isExclusion && stations.length === 0) return alert("Please add at least one pickup station.");

    setLoading(true);
    try {
      await locationsApi.createZone({
        name, geometry: drawnGeometry, delivery_fee: fee, is_exclusion: isExclusion,
        priority: isExclusion ? 100 : 10, stations: isExclusion ? [] : stations,
      });
      setName(""); setDrawnGeometry(null); setIsExclusion(false); setFee(50);
      setStations([]); setCurrentStationName(""); setCurrentStationPos(null); setMode("draw"); 
      fetchZones(); 
    } catch (error: any) {
      alert(`Error: ${error.response?.data?.geometry?.[0] || error.response?.data?.error}`);
    } finally {
      setLoading(false);
    }
  };

  // --- MODAL EDIT ACTIONS ---
  const openZoneEdit = (zone: any) => {
    setEditModal({ type: "zone", zoneId: zone.id, name: zone.name, fee: zone.delivery_fee });
  };

  const openStationEdit = (zone: any, index: number, station: any) => {
    setEditModal({ type: "station", zoneId: zone.id, stationIndex: index, name: station.name, fee: 0 });
  };

  const handleSaveEdit = async () => {
    if (!editModal || !editModal.name.trim()) return alert("Name cannot be empty.");
    
    try {
      if (editModal.type === "zone") {
        await locationsApi.updateZone(editModal.zoneId, { name: editModal.name, delivery_fee: Number(editModal.fee) });
      } else {
        const zone = zones.find(z => z.id === editModal.zoneId);
        const updatedStations = [...zone.stations];
        updatedStations[editModal.stationIndex!].name = editModal.name;
        await locationsApi.updateZone(editModal.zoneId, { stations: updatedStations });
      }
      setEditModal(null);
      fetchZones();
    } catch (e) {
      alert("Failed to save changes.");
    }
  };

  const handleToggleActive = async (zone: any) => {
    try {
      await locationsApi.updateZone(zone.id, { is_active: !zone.is_active });
      fetchZones();
    } catch (error) { alert("Failed to update status."); }
  };

  const canSave = Boolean(drawnGeometry && name && !loading);

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto">
      
      {/* 🚨 MODAL OVERLAY FOR EDITING */}
      {editModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-in fade-in backdrop-blur-sm">
          <div className="bg-white dark:bg-gray-900 rounded-xl shadow-xl w-full max-w-md p-6 relative">
            <button 
              onClick={() => setEditModal(null)} 
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
            >
              <X size={20} />
            </button>
            <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2 mb-4">
              <Pencil size={18} className="text-blue-600"/>
              Edit {editModal.type === "zone" ? "Zone Details" : "Station Name"}
            </h3>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Name</label>
                <input
                  type="text" value={editModal.name} onChange={(e) => setEditModal({ ...editModal, name: e.target.value })}
                  className="w-full border border-gray-300 dark:border-gray-700 rounded-lg p-2.5 bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {editModal.type === "zone" && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Delivery Fee (ETB)</label>
                  <input
                    type="number" value={editModal.fee} onChange={(e) => setEditModal({ ...editModal, fee: Number(e.target.value) })}
                    className="w-full border border-gray-300 dark:border-gray-700 rounded-lg p-2.5 bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}

              <div className="flex gap-2 pt-4">
                <button onClick={handleSaveEdit} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2.5 rounded-lg font-medium flex items-center justify-center gap-2">
                  <CheckCircle size={16} /> Save
                </button>
                <button onClick={() => setEditModal(null)} className="px-4 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 py-2.5 rounded-lg font-medium">
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* HEADER */}
      <div className="mb-6">
        <h5 className="text-lg md:text-xl font-bold flex items-center gap-2">
          <MapPin className="w-6 h-6 text-blue-600" /> Delivery Zones & Pickup Stations
        </h5>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* LEFT COLUMN: MAP & LIST (Takes 2/3 width) */}
        <div className="lg:col-span-2 relative z-0 flex flex-col gap-4">
          {/* Map Container with a fixed, slightly smaller height for better scrolling */}
          <div className="rounded-xl overflow-hidden shadow-sm border border-gray-200 dark:border-gray-800">
             <ZoneMap 
                existingZones={zones.filter(z => z.is_active)} 
                onZoneDrawn={setDrawnGeometry} stations={stations} setStations={setStations}
                currentStationPos={currentStationPos} setCurrentStationPos={setCurrentStationPos}
                mode={editingStation ? "station" : mode} focusPos={focusPos} 
                editingStationIndex={editingStation ? editingStation.index : null}
              />
          </div>
          
          {/* ACTIVE ZONES LIST */}
          <div className="bg-white dark:bg-gray-900 p-4 rounded-xl shadow-sm border border-gray-200 dark:border-gray-800">
            <h3 className="font-semibold text-gray-900 dark:text-white mb-3">Manage Existing Zones</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {zones.map((z) => (
                <div key={z.id} className={`p-3 rounded-lg border flex flex-col gap-2 ${z.is_active ? 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700' : 'bg-gray-100 dark:bg-gray-800/50 border-gray-200 border-dashed opacity-75'}`}>
                  
                  {/* Zone Header */}
                  <div className="flex justify-between items-start">
                    <div>
                      <p onClick={() => zoomToZone(z)} className="font-bold text-sm text-gray-900 dark:text-white flex items-center gap-1.5 cursor-pointer hover:text-blue-600" title="Click to zoom">
                        {z.is_exclusion ? <span className="text-red-500">🚫</span> : <MapPin size={14} className="text-blue-500"/>} 
                        {z.name}
                      </p>
                      <p className="text-xs text-gray-500">Fee: <strong className="text-blue-600">{Number(z.delivery_fee).toFixed(2)} ETB</strong></p>
                    </div>
                    
                    <div className="flex gap-1">
                      <button onClick={() => openZoneEdit(z)} className="p-1.5 text-gray-500 hover:text-blue-600 rounded-md bg-gray-50 dark:bg-gray-800" title="Edit Zone"><Pencil size={16} /></button>
                      <button onClick={() => handleToggleActive(z)} className={`p-1.5 rounded-md bg-gray-50 dark:bg-gray-800 ${z.is_active ? 'text-emerald-600 hover:bg-emerald-100' : 'text-gray-400 hover:bg-gray-200'}`} title={z.is_active ? "Deactivate" : "Activate"}>
                        {z.is_active ? <Power size={16} /> : <PowerOff size={16} />}
                      </button>
                      <button onClick={() => { if(window.confirm("Delete this zone?")) locationsApi.deleteZone(z.id).then(fetchZones); }} className="p-1.5 text-red-500 hover:text-red-700 rounded-md bg-gray-50 dark:bg-gray-800" title="Delete Zone"><Trash2 size={16} /></button>
                    </div>
                  </div>
                  
                  {/* Stations List */}
                  {!z.is_exclusion && z.stations?.length > 0 && (
                    <div className="flex flex-col gap-1.5 mt-2">
                      {z.stations.map((st:any, i:number) => (
                        <div key={i} className="flex justify-between items-center bg-gray-50 dark:bg-gray-800/50 p-1.5 rounded border border-gray-100 dark:border-gray-700 text-xs">
                          <span onClick={() => setFocusPos({ lat: st.lat, lng: st.lng })} className="text-blue-700 dark:text-blue-300 font-medium cursor-pointer hover:underline flex items-center gap-1" title="Click to zoom">
                             <Navigation size={10} /> {st.name}
                          </span>
                          <div className="flex gap-1">
                            <button onClick={() => openStationEdit(z, i, st)} className="text-gray-400 hover:text-blue-500 p-1"><Pencil size={12} /></button>
                            <button onClick={() => startMovingStation(z, i, st)} className="text-gray-400 hover:text-orange-500 p-1"><Move size={12} /></button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: CREATE PANEL (Takes 1/3 width) */}
        <div className="bg-white dark:bg-gray-900 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-gray-800 h-fit sticky top-4">
          
          {editingStation ? (
             <div className="p-4 bg-orange-50 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-900 rounded-lg animate-in fade-in">
                <h4 className="font-bold text-orange-800 dark:text-orange-300 flex items-center gap-2 mb-2"><Crosshair size={16}/> Move Station</h4>
                <p className="text-xs text-orange-700 dark:text-orange-400 mb-3">Click the map or drag the pin to set the new location.</p>
                <div className="flex gap-2">
                    <button onClick={saveMovedStation} disabled={!currentStationPos} className="flex-1 bg-orange-600 hover:bg-orange-700 text-white py-2 rounded text-sm font-medium disabled:opacity-50">Save Location</button>
                    <button onClick={() => { setEditingStation(null); setCurrentStationPos(null); }} className="px-3 bg-white dark:bg-gray-800 border border-orange-300 dark:border-orange-700 text-orange-700 dark:text-orange-300 hover:bg-orange-100 py-2 rounded text-sm">Cancel</button>
                </div>
             </div>
          ) : (
             <>
                <div className="flex p-1 bg-gray-100 dark:bg-gray-800 rounded-lg mb-5">
                    <button onClick={() => setMode("draw")} className={`flex-1 py-2 text-sm font-medium rounded-md flex items-center justify-center gap-2 transition-all ${mode === "draw" ? "bg-white dark:bg-gray-700 shadow-sm text-blue-600" : "text-gray-500 hover:text-gray-700"}`}>
                      <PenTool size={16} /> 1. Draw Area
                    </button>
                    <button onClick={() => setMode("station")} disabled={isExclusion} className={`flex-1 py-2 text-sm font-medium rounded-md flex items-center justify-center gap-2 transition-all ${isExclusion ? "opacity-50 cursor-not-allowed" : ""} ${mode === "station" ? "bg-white dark:bg-gray-700 shadow-sm text-emerald-600" : "text-gray-500 hover:text-gray-700"}`}>
                      <Navigation size={16} /> 2. Add Stations
                    </button>
                </div>

                {mode === "draw" ? (
                    <div className="space-y-5 animate-in fade-in">
                      <p className="text-sm text-gray-500 mb-2">Click the <b>⬟ Polygon icon</b> (top right of map) and draw the coverage area.</p>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Zone Name</label>
                        <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Bole Sub-City" className="w-full border border-gray-300 dark:border-gray-700 rounded-lg p-2.5 bg-gray-50 dark:bg-gray-800" />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Delivery Fee (ETB)</label>
                        <input type="number" value={fee} onChange={(e) => setFee(Number(e.target.value))} className="w-full border border-gray-300 dark:border-gray-700 rounded-lg p-2.5 bg-gray-50 dark:bg-gray-800" />
                      </div>
                      <div className="flex items-start gap-3 p-3 bg-red-50 dark:bg-red-950/20 rounded-lg border border-red-100 dark:border-red-900/50">
                        <input type="checkbox" checked={isExclusion} onChange={(e) => { setIsExclusion(e.target.checked); if (e.target.checked) setMode("draw"); }} id="exclusion" className="mt-1 w-4 h-4 text-red-600 rounded" />
                        <div>
                          <label htmlFor="exclusion" className="text-sm font-semibold text-red-700 dark:text-red-400 cursor-pointer">Block this area</label>
                          <p className="text-xs text-red-600/80 mt-0.5">Prevent delivery in this shape.</p>
                        </div>
                      </div>
                    </div>
                ) : (
                    <div className="space-y-5 animate-in fade-in">
                      {!drawnGeometry ? (
                         <div className="p-4 bg-amber-50 text-amber-700 text-sm rounded-lg border border-amber-200">⚠️ You must draw an area first before adding stations.</div>
                      ) : (
                        <>
                          <p className="text-sm text-gray-500 mb-2">Click anywhere on the map to drop a pin.</p>
                          <div className="space-y-3 bg-gray-50 dark:bg-gray-800/50 p-3 rounded-lg border border-gray-200 dark:border-gray-700">
                            <div>
                              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Station Name</label>
                              <input type="text" value={currentStationName} onChange={(e) => setCurrentStationName(e.target.value)} placeholder="e.g. Bole Medhanialem Church" className="w-full border border-gray-300 dark:border-gray-600 rounded-lg p-2 text-sm bg-white dark:bg-gray-800" />
                            </div>
                            <div className="flex gap-2 text-xs text-gray-600 dark:text-gray-400">
                              <MapPin size={16} className="text-blue-500 shrink-0" />
                              {currentStationPos ? `Pin set at: ${currentStationPos.lat.toFixed(4)}, ${currentStationPos.lng.toFixed(4)}` : "Click the map to drop a station pin."}
                            </div>
                            <button onClick={handleAddStation} disabled={!currentStationName || !currentStationPos} className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-50">
                              <PlusCircle size={16} /> Add Station
                            </button>
                          </div>
                          {stations.length > 0 && (
                            <div className="mt-3 space-y-2">
                              <h4 className="text-xs font-semibold text-gray-500 uppercase">Added Stations ({stations.length})</h4>
                              {stations.map((st, i) => (
                                <div key={i} className="flex justify-between items-center text-sm p-2 bg-blue-50 dark:bg-blue-900/20 rounded border border-blue-100 dark:border-blue-900/50">
                                  <div className="flex items-center gap-2 truncate"><Navigation size={14} className="text-blue-500 shrink-0" /><span className="font-medium text-blue-900 dark:text-blue-200 truncate">{st.name}</span></div>
                                  <button onClick={() => setStations(stations.filter((_, idx) => idx !== i))} className="text-red-500 hover:text-red-700 p-1"><Trash2 size={14} /></button>
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                )}

                <hr className="my-6 border-gray-200 dark:border-gray-800" />
                <button onClick={handleSaveZone} disabled={!canSave} className={`w-full py-2.5 mt-2 rounded-lg font-medium transition-all ${canSave ? "bg-blue-600 hover:bg-blue-700 text-white shadow-md shadow-blue-500/20" : "bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-500 cursor-not-allowed"}`}>
                    {loading ? "Saving..." : "Save Zone"}
                </button>
             </>
          )}
        </div>
      </div>
    </div>
  );
}