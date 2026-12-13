// Agency labels for a route option, in the order the rider uses them (See Agencies Used story, task #96).
// Uses agency_1, then agency_mid (the middle ride of a 2-transfer trip), then agency_2 from the route search.
// The same agency twice in a row is shown once.

const AGENCY_NAMES = {
  ttc: 'TTC',
  gotransit: 'GO Transit',
  miway: 'MiWay',
  yrt: 'YRT',
  brampton_transit: 'Brampton Transit',
  durham_region_transit: 'Durham Region Transit',
};

// The display name for an agency ID.
export function agencyLabel(agencyId) {
  return AGENCY_NAMES[String(agencyId).toLowerCase()] || String(agencyId);
}

// The agencies a route uses, in order, without repeats.
export default function getRouteAgencies(route) {
  if (!route) return [];

  const labels = [];
  for (const agencyId of [route.agency_1, route.agency_mid, route.agency_2]) {
    if (!agencyId) continue;
    const label = agencyLabel(agencyId);
    if (labels[labels.length - 1] !== label) {
      labels.push(label);
    }
  }
  return labels;
}
