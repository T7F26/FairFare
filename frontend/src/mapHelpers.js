// Map setup helpers for the See Route on Map story (task #292).
import L from 'leaflet';

// OpenStreetMap tiles are free and need no API key.
export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

// Downtown Toronto, used when there are no points to show yet.
export const DEFAULT_CENTER = [43.6532, -79.3832];
export const DEFAULT_ZOOM = 11;

// Turns one point into [lat, lon]. Accepts [lat, lon] or { lat, lon }, numbers or text.
export function toLatLon(point) {
  const lat = Number(Array.isArray(point) ? point[0] : point?.lat);
  const lon = Number(
    Array.isArray(point) ? point[1] : (point?.lon ?? point?.lng),
  );
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return [lat, lon];
}

// Cleans up legs: each leg is a list of [lat, lon] points. Bad points and empty legs are dropped.
export function cleanLegs(legs) {
  if (!Array.isArray(legs)) return [];
  return legs
    .map((leg) => (Array.isArray(leg) ? leg.map(toLatLon).filter(Boolean) : []))
    .filter((leg) => leg.length > 0);
}

// Every point of every leg, for zooming the map to fit them all.
export function allPoints(legs) {
  return cleanLegs(legs).flat();
}

// Vite breaks Leaflet's default marker images, so markers use a small HTML icon (L.divIcon).
// kind is added as a class (for example "start", "end", "stop" or "transfer") for styling.
export function makeMarkerIcon(kind = 'stop', label = '') {
  return L.divIcon({
    className: `route-map-marker route-map-marker-${kind}`,
    html: label ? `<span>${String(label).replace(/[<>&"]/g, '')}</span>` : '',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}
