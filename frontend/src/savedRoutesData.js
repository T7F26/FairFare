// Helpers for the Saved Routes screen (See Saved Routes story, tasks #312 and #314).
import { formatLastUpdated, parseLastUpdated } from './lastUpdated.js';

// Accepts a list, or { favorites: [...] } / { routes: [...] }, from GET /api/favorites.
export function toSavedRouteList(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.favorites)) return data.favorites;
  if (Array.isArray(data?.routes)) return data.routes;
  return [];
}

// "Scarborough Town Centre → Union Station"
export function savedRouteTrip(route) {
  const start = route?.start_name || 'Unknown start';
  const end = route?.end_name || 'Unknown destination';
  return `${start} → ${end}`;
}

// "Saved on Dec 9, 2026". The favorites table keeps the date in added_at.
export function savedOnText(route) {
  const date = parseLastUpdated(
    route?.added_at ?? route?.saved_at ?? route?.created_at ?? null,
  );
  return date ? `Saved on ${formatLastUpdated(date)}` : '';
}
