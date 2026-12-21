import { MapContainer, TileLayer, FeatureGroup, Polygon, Marker, useMapEvents, useMap } from 'react-leaflet';
import { EditControl } from 'react-leaflet-draw';
import 'leaflet/dist/leaflet.css';
import 'leaflet-draw/dist/leaflet.draw.css';
import L from 'leaflet';
import { useEffect } from 'react';

// Fix marker icon
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

interface ZoneMapProps {
  existingZones: any[];
  onZoneDrawn: (geojson: any) => void;
  stations: { name: string, lat: number, lng: number }[];
  setStations: (stations: { name: string, lat: number, lng: number }[]) => void;
  currentStationPos: { lat: number, lng: number } | null;
  setCurrentStationPos: (pos: { lat: number, lng: number }) => void;
  mode: "draw" | "station";
  focusPos?: { lat: number, lng: number } | null; // <-- NEW
  editingStationIndex?: number | null; // <-- NEW
}

function MapEvents({ mode, onMapClick }: { mode: "draw" | "station", onMapClick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      if (mode === "station") {
        onMapClick(e.latlng.lat, e.latlng.lng);
      }
    },
  });
  return null;
}

// Helper to fly to selected coords
function MapFlyer({ targetPos }: { targetPos: { lat: number, lng: number } | null | undefined }) {
  const map = useMap();
  useEffect(() => {
    if (targetPos) {
      map.flyTo([targetPos.lat, targetPos.lng], 16, { duration: 1.5 });
    }
  }, [targetPos, map]);
  return null;
}

export default function ZoneMap({ 
  existingZones, 
  onZoneDrawn, 
  stations, 
  setStations,
  currentStationPos, 
  setCurrentStationPos,
  mode,
  focusPos,
  editingStationIndex
}: ZoneMapProps) {
  
  const _onCreated = (e: any) => {
    if (e.layerType === 'polygon') {
      onZoneDrawn(e.layer.toGeoJSON().geometry);
    }
  };

  // When editing a station, we should show the pin at currentStationPos instead of the old one
  const displayStations = stations.map((st, idx) => {
      if (editingStationIndex === idx && currentStationPos) {
          return { ...st, lat: currentStationPos.lat, lng: currentStationPos.lng };
      }
      return st;
  });

  return (
    <div className="h-[600px] w-full rounded-lg overflow-hidden border border-gray-300 dark:border-gray-700 relative z-0">
      <MapContainer center={[9.03, 38.74]} zoom={12} className="h-full w-full">
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        
        <MapFlyer targetPos={focusPos} />

        {/* Saved Zones */}
        {existingZones.map((zone) => {
          if (!zone.geometry || !zone.geometry.coordinates) return null;
          const positions = zone.geometry.coordinates[0].map((c: any) => [c[1], c[0]]);
          
          return (
            <FeatureGroup key={zone.id}>
              <Polygon 
                positions={positions} 
                pathOptions={{ color: zone.is_exclusion ? 'red' : 'blue', fillOpacity: 0.2 }} 
              />
              {(zone.stations || []).map((station: any, idx: number) => (
                <Marker key={`${zone.id}-st-${idx}`} position={[station.lat, station.lng]} />
              ))}
            </FeatureGroup>
          );
        })}

        {/* New/Editing Stations */}
        {displayStations.map((st, idx) => (
          <Marker 
            key={`new-st-${idx}`} 
            position={[st.lat, st.lng]}
            draggable={true}
            eventHandlers={{
              dragend: (e) => {
                const newPos = e.target.getLatLng();
                // If editing, update the current position
                if (editingStationIndex === idx) {
                    setCurrentStationPos({ lat: newPos.lat, lng: newPos.lng });
                } else {
                    const updated = [...stations];
                    updated[idx] = { ...updated[idx], lat: newPos.lat, lng: newPos.lng };
                    setStations(updated);
                }
              }
            }}
          />
        ))}

        {/* Current Pin (If not editing an existing one) */}
        {currentStationPos && editingStationIndex === null && (
          <Marker 
            position={[currentStationPos.lat, currentStationPos.lng]} 
            draggable={true}
            eventHandlers={{
              dragend: (e) => {
                const newPos = e.target.getLatLng();
                setCurrentStationPos({ lat: newPos.lat, lng: newPos.lng });
              }
            }}
          />
        )}

        <MapEvents mode={mode} onMapClick={(lat, lng) => setCurrentStationPos({ lat, lng })} />

        <FeatureGroup>
          <EditControl
            position="topright"
            onCreated={_onCreated}
            draw={{
              polygon: mode === "draw", 
              rectangle: false, circle: false, circlemarker: false, polyline: false, marker: false,
            }}
            edit={{
              edit: false,
              remove: false
            }}
          />
        </FeatureGroup>
      </MapContainer>
    </div>
  );
}