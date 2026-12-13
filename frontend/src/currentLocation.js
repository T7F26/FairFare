import { isPointInGTA } from './gtaBoundary.js';

// Turns the browser position into a starting point, or a status when it is outside the GTA or not found.
export async function resolveCurrentLocation(position, { signal } = {}) {
  if (signal?.aborted) return { status: 'cancelled' };

  const { latitude: lat, longitude: lon } = position?.coords ?? {};
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    Math.abs(lat) > 90 ||
    Math.abs(lon) > 180
  ) {
    return { status: 'not-found' };
  }
  if (!isPointInGTA(lon, lat)) return { status: 'outside-gta' };

  const token = import.meta.env.VITE_MAPBOX_TOKEN;
  if (!token) return { status: 'not-found' };

  const url = new URL(
    `https://api.mapbox.com/geocoding/v5/mapbox.places/${lon},${lat}.json`,
  );
  url.search = new URLSearchParams({
    types: 'address,poi',
    limit: '1',
    access_token: token,
  }).toString();

  try {
    const response = await fetch(url.toString(), { signal });
    if (signal?.aborted) return { status: 'cancelled' };
    if (!response.ok) return { status: 'not-found' };

    const data = await response.json();
    if (signal?.aborted) return { status: 'cancelled' };
    const name = Array.isArray(data?.features)
      ? data.features[0]?.place_name
      : null;
    if (typeof name !== 'string' || !name.trim())
      return { status: 'not-found' };

    return { status: 'applied', place: { name, lat, lon } };
  } catch {
    return { status: signal?.aborted ? 'cancelled' : 'not-found' };
  }
}
