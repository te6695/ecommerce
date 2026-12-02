import { useState } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents, Polygon } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Fix marker icon
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

function LocationMarker({ position, setPosition }: { position: L.LatLng | null, setPosition: (p: L.LatLng) => void }) {
  useMapEvents({
    click(e) {
      setPosition(e.latlng);
    },
  });
  return position === null ? null : <Marker position={position} />;
}

export default function CheckoutMapPicker({ position, setPosition, zones }: { position: any, setPosition: any, zones: any[] }) {
  return (
    <div className="h-[300px] w-full rounded-lg overflow-hidden border border-gray-300 dark:border-gray-700 relative z-0">
      <MapContainer center={[9.03, 38.74]} zoom={12} className="h-full w-full">
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        
        {/* Draw the delivery zones for visual reference */}
        {zones.map((zone, idx) => {
          const positions = zone.geometry.coordinates[0].map((c: any) => [c[1], c[0]]);
          return <Polygon key={idx} positions={positions} pathOptions={{ color: 'blue', fillOpacity: 0.2 }} />;
        })}

        <LocationMarker position={position} setPosition={setPosition} />
      </MapContainer>
    </div>
  );
}