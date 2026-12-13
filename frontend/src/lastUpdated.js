// Helpers for the last-updated date table on Import Data (See Last-Updated Date story, task #258).

// The six agencies, in the same order as the upload form, with their database ids.
export const AGENCY_ROWS = [
  { id: 'ttc', name: 'TTC' },
  { id: 'gotransit', name: 'GO Transit' },
  { id: 'miway', name: 'MiWay' },
  { id: 'yrt', name: 'York Region Transit' },
  { id: 'brampton_transit', name: 'Brampton Transit' },
  { id: 'durham_region_transit', name: 'Durham Region Transit' },
];

// An agency is out of date when it was last updated more than this many days before today.
export const OUT_OF_DATE_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

// Turns the date the backend sends into a local calendar date, or null when there is no usable date.
// A plain "2026-12-08" is read as that day here, not as UTC midnight (which would show Dec 7 in Toronto).
export function parseLastUpdated(value) {
  if (value === null || value === undefined || value === '') return null;

  const text = String(value).trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const date = dateOnly
    ? new Date(
        Number(dateOnly[1]),
        Number(dateOnly[2]) - 1,
        Number(dateOnly[3]),
      )
    : new Date(text);

  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

// "Dec 8, 2026", or "Never" when there is no date.
export function formatLastUpdated(date) {
  if (!date) return 'Never';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

// Out of date when the date is more than 30 days before today, or when there is no date (Never).
export function isOutOfDate(date, today = new Date()) {
  if (!date) return true;
  const todayDate = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  const daysOld = Math.round((todayDate - date) / DAY_MS);
  return daysOld > OUT_OF_DATE_DAYS;
}

// Matches the backend rows to the six agencies. Accepts a list or { agencies: [...] },
// with agency_id (or agency_name) and last_updated (or lastUpdated) on each row.
export function buildAgencyDates(data) {
  const rows = Array.isArray(data)
    ? data
    : Array.isArray(data?.agencies)
      ? data.agencies
      : [];

  return AGENCY_ROWS.map((agency) => {
    const row = rows.find((item) => {
      const id = String(item?.agency_id ?? item?.agencyId ?? '').toLowerCase();
      const name = String(
        item?.agency_name ?? item?.agencyName ?? '',
      ).toLowerCase();
      return id === agency.id || name === agency.name.toLowerCase();
    });
    return {
      ...agency,
      lastUpdated: parseLastUpdated(
        row?.last_updated ?? row?.lastUpdated ?? null,
      ),
    };
  });
}
