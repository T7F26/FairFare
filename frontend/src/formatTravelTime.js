// Formats a route's travel time for the route cards (See Travel Time story).
// minutes is the total trip time worked out by Mikias's task, sent as travel_time_minutes.
// Examples: 55 -> "55 min", 60 -> "1 h", 75 -> "1 h 15 min".
export default function formatTravelTime(minutes) {
  if (minutes === null || minutes === undefined || minutes === '') {
    return 'Time not available';
  }

  const total = Math.round(Number(minutes));
  if (!Number.isFinite(total) || total < 0) {
    return 'Time not available';
  }

  if (total < 60) {
    return `${total} min`;
  }

  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
