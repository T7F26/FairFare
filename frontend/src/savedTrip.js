// Turns a saved route's start or end into a place for Trip Search (Search Saved Route Again story, #320).
// Accepts { name, lat, lon } (or start_name/start_lat/start_lon style fields) and gives
// { id, name, lat, lon } like a place picked from the suggestions. The id is built from the
// coordinates so the "Start and destination can't be the same" check still works.
export function toSavedPlace(point) {
  if (!point) return null;

  const name =
    point.name ?? point.stop_name ?? point.start_name ?? point.end_name ?? '';
  const lat = Number(point.lat ?? point.start_lat ?? point.end_lat);
  const lon = Number(point.lon ?? point.start_lon ?? point.end_lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  return { ...point, id: point.id ?? `saved:${lat},${lon}`, name, lat, lon };
}
