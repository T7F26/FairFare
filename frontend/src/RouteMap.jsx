// Route map (See Route on Map story, tasks #292 and #294).
// Leaflet with react-leaflet and free OpenStreetMap tiles (no API key).
// legs: a list of legs, each a list of [lat, lon] points. The map zooms to fit all of them.
import { useEffect } from 'react';
import {
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  useMap,
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './RouteMap.css';
import {
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  OSM_ATTRIBUTION,
  OSM_TILE_URL,
  allPoints,
  cleanLegs,
  makeMarkerIcon,
  toLatLon,
} from './mapHelpers.js';

// Zooms the map so every point of every leg is visible.
function FitToLegs({ points }) {
  const map = useMap();
  const pointsKey = JSON.stringify(points);

  useEffect(() => {
    const list = JSON.parse(pointsKey);
    if (list.length === 0) return;
    if (list.length === 1) {
      map.setView(list[0], 15);
      return;
    }
    map.fitBounds(L.latLngBounds(list), { padding: [24, 24] });
  }, [map, pointsKey]);

  return null;
}

// The display name of a stop, or the fallback.
function getStopName(stop, fallback) {
  if (!stop) return fallback;
  if (typeof stop === 'string') return stop;
  return stop.name || stop.stop_name || stop.title || fallback;
}

// Turns transfer stops into map markers with a position and a name.
function normalizeTransfers(transfers) {
  if (!Array.isArray(transfers) || transfers.length === 0) return [];
  return transfers
    .map((item, idx) => {
      const position = toLatLon(item?.position ?? item?.coords ?? item);
      if (!position) return null;
      const rawName = getStopName(item, `Stop ${idx + 1}`);
      const label = rawName.startsWith('Transfer at ')
        ? rawName
        : `Transfer at ${rawName}`;
      return { key: `transfer-${idx}`, position, label };
    })
    .filter(Boolean);
}

// Map of a route: the line for each leg and markers for the start, end and transfers.
export default function RouteMap({
  legs = [],
  stops = [],
  transfers = [],
  startName = '',
  endName = '',
  children,
  className = '',
}) {
  const cleaned = cleanLegs(legs);
  const points = allPoints(cleaned);
  const firstStop = Array.isArray(stops) ? stops[0] : null;
  const lastStop =
    Array.isArray(stops) && stops.length > 0 ? stops[stops.length - 1] : null;

  const startPos =
    toLatLon(firstStop?.position ?? firstStop?.coords ?? firstStop) ??
    points[0];
  const endPos =
    toLatLon(lastStop?.position ?? lastStop?.coords ?? lastStop) ??
    (points.length > 1 ? points[points.length - 1] : null);

  const resolvedStartLabel = getStopName(firstStop, startName);
  const resolvedEndLabel = getStopName(lastStop, endName);
  const transferMarkers = normalizeTransfers(transfers);

  return (
    <div className={`route-map ${className}`.trim()} data-testid="route-map">
      <MapContainer
        center={startPos || DEFAULT_CENTER}
        zoom={DEFAULT_ZOOM}
        scrollWheelZoom={false}
        className="route-map-container"
      >
        <TileLayer url={OSM_TILE_URL} attribution={OSM_ATTRIBUTION} />

        {cleaned.map((leg, index) => (
          <Polyline
            key={index}
            positions={leg}
            // Leaflet only applies className when the line is created, so it is passed directly here.
            className={`route-map-leg route-map-leg-${index + 1}`}
          />
        ))}

        {startPos && (
          <Marker
            position={startPos}
            icon={makeMarkerIcon('start', resolvedStartLabel)}
            title={resolvedStartLabel || 'Start'}
          />
        )}

        {transferMarkers.map((transfer) => (
          <Marker
            key={transfer.key}
            position={transfer.position}
            icon={makeMarkerIcon('transfer', transfer.label)}
            title={transfer.label}
          />
        ))}

        {endPos && points.length > 1 && (
          <Marker
            position={endPos}
            icon={makeMarkerIcon('end', resolvedEndLabel)}
            title={resolvedEndLabel || 'Destination'}
          />
        )}

        {children}

        <FitToLegs points={points} />
      </MapContainer>
    </div>
  );
}
