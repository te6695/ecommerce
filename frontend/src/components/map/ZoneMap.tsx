import { MapContainer, TileLayer, FeatureGroup, Polygon, Marker, useMapEvents } from 'react-leaflet';
import { EditControl } from 'react-leaflet-draw';
import 'leaflet/dist/leaflet.css';
import 'leaflet-draw/dist/leaflet.draw.css';
import L from 'leaflet';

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
  stationPos: { lat: number; lng: number } | null;
  setStationPos: (pos: { lat: number; lng: number }) => void;
}

// We use this component to control clicks natively
function MapEvents({ onMapClick }: { onMapClick: (lat: number, lng: number) => void }) {
  const map = useMapEvents({
    click(e) {
      // Check if we are currently in drawing mode
      const drawnItems = (map as any)._drawnItems;
      const isDrawing = document.querySelector('.leaflet-drawing');
      
      // If the user is NOT actively drawing a polygon, drop the pin
      if (!isDrawing) {
        onMapClick(e.latlng.lat, e.latlng.lng);
      }
    },
  });
  return null;
}

export default function ZoneMap({ existingZones, onZoneDrawn, stationPos, setStationPos }: ZoneMapProps) {
  const _onCreated = (e: any) => {
    if (e.layerType === 'polygon') {
      onZoneDrawn(e.layer.toGeoJSON().geometry);
    }
  };

  return (
    <div className="h-[600px] w-full rounded-lg overflow-hidden border border-gray-300 dark:border-gray-700 relative z-0">
      <MapContainer center={[9.03, 38.74]} zoom={12} className="h-full w-full">
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        
        {/* Existing Zones */}
        {existingZones.map((zone) => {
          const positions = zone.geometry.coordinates[0].map((c: any) => [c[1], c[0]]);
          return (
            <Polygon 
              key={zone.id} 
              positions={positions} 
              pathOptions={{ color: zone.is_exclusion ? 'red' : 'blue', fillOpacity: 0.2 }} 
            />
          );
        })}

        {/* Existing Stations (for zones already saved) */}
        {existingZones.map(zone => zone.station_latitude && zone.station_longitude && (
           <Marker key={`station-${zone.id}`} position={[zone.station_latitude, zone.station_longitude]} />
        ))}

        {/* Current Station Pin being placed */}
        {stationPos && <Marker position={[stationPos.lat, stationPos.lng]} />}

        {/* Listen for clicks to place station */}
        <MapEvents onMapClick={(lat, lng) => setStationPos({ lat, lng })} />

        {/* Drawing Tool */}
        <FeatureGroup>
          <EditControl
            position="topright"
            onCreated={_onCreated}
            draw={{
              rectangle: false,
              circle: false,
              circlemarker: false,
              polyline: false,
              marker: false,
              polygon: true,
            }}
          />
        </FeatureGroup>
      </MapContainer>
    </div>
  );
}