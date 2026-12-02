import { MapContainer, TileLayer, Marker, Circle, Polygon, Popup, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect } from "react";

// Fix for default marker icons
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png",
  iconUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png",
  shadowUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png",
});

function LocationMarker({ position, setPosition }: { position: L.LatLng | null, setPosition: (pos: L.LatLng) => void }) {
  useMapEvents({
    click(e) {
      setPosition(e.latlng);
    },
  });
  return position === null ? null : <Marker position={position} />;
}

// Helper component to smoothly fly to the selected station
function MapController({ selectedStation }: { selectedStation: any }) {
  const map = useMap();
  
  useEffect(() => {
    // If the station has coordinates, fly to it and zoom in
    if (selectedStation && selectedStation.latitude && selectedStation.longitude) {
      map.flyTo([Number(selectedStation.latitude), Number(selectedStation.longitude)], 15, {
        duration: 1.5 
      });
    }
  }, [selectedStation, map]);
  
  return null;
}

export default function CheckoutMapPicker({ 
  position, 
  setPosition, 
  zones, 
  blockedZones = [],
  stations = [],           
  selectedStation = null,  
  onSelectStation          
}: { 
  position: L.LatLng | null; 
  setPosition: (pos: L.LatLng) => void; 
  zones: any[]; 
  blockedZones?: any[];
  stations?: any[];
  selectedStation?: any;
  onSelectStation?: (station: any) => void;
}) {
  
  const renderZone = (zone: any, isBlocked: boolean, idx: number) => {
    const pathOptions = { 
        color: isBlocked ? "red" : "blue", 
        fillColor: isBlocked ? "red" : "blue", 
        fillOpacity: isBlocked ? 0.2 : 0.15,
        dashArray: isBlocked ? "5, 5" : undefined
    };

    if (zone.latitude != null && zone.longitude != null) {
      return (
        <Circle
          key={`${isBlocked ? 'blocked' : 'active'}-${idx}`}
          center={[Number(zone.latitude), Number(zone.longitude)]}
          radius={Number(zone.radius_meters) || 2000}
          pathOptions={pathOptions}
        />
      );
    }

    if (zone.geometry && zone.geometry.coordinates) {
      if (zone.geometry.type === "Polygon") {
          const positions = zone.geometry.coordinates[0].map((coord: any) => [coord[1], coord[0]]);
          return <Polygon key={`${isBlocked ? 'blocked' : 'active'}-${idx}`} positions={positions} pathOptions={pathOptions} />;
      } 
      else if (zone.geometry.type === "MultiPolygon") {
          return zone.geometry.coordinates.map((polygon: any, pIdx: number) => {
              const polyPositions = polygon[0].map((coord: any) => [coord[1], coord[0]]);
              return <Polygon key={`${isBlocked ? 'blocked' : 'active'}-${idx}-${pIdx}`} positions={polyPositions} pathOptions={pathOptions} />;
          });
      }
    }
    return null;
  };

  return (
    <div className="h-64 w-full rounded-lg overflow-hidden border border-gray-200 z-0 relative">
      <MapContainer center={[9.0300, 38.7400]} zoom={12} scrollWheelZoom={true} className="h-full w-full">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        
        <MapController selectedStation={selectedStation} />

        {zones.map((zone, idx) => renderZone(zone, false, idx))}
        {blockedZones.map((zone, idx) => renderZone(zone, true, idx))}

        {stations.map((station, idx) => {
            // Safety check: if a manager saved a station without coordinates, skip it
            if (!station.latitude || !station.longitude) return null;
            
            return (
                <Marker 
                    key={`station-${idx}`} 
                    position={[Number(station.latitude), Number(station.longitude)]}
                    eventHandlers={{
                        click: () => {
                            if (onSelectStation) onSelectStation(station);
                        }
                    }}
                >
                    <Popup>
                        <strong className="text-gray-900">{station.name}</strong><br/>
                        <span className="text-xs text-gray-500">Click to select</span>
                    </Popup>
                </Marker>
            );
        })}

        <LocationMarker position={position} setPosition={setPosition} />
      </MapContainer>
    </div>
  );
}