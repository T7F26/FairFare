// Form messages and fallback values for Enter Test Trip (task #111).

// Payment method values used by the Fare Tests form: 0 = Cash, 1 = PRESTO.
export const PRESTO = '1';

// A dollars-and-cents amount, like 3, 3.3, 3.30 or $3.30.
const FARE_PATTERN = /^\$?\d+(\.\d{1,2})?$/;

// Returns the message for the official fare, or "" when it is a dollars-and-cents amount.
export function getOfficialFareMessage(value) {
  const text = String(value ?? '').trim();
  if (!text) return 'Enter the official fare';
  if (!FARE_PATTERN.test(text)) return 'Enter a fare in dollars and cents';
  return '';
}

// The Adult category is the fallback when no category is chosen.
export function findAdultCategoryId(list) {
  const adult = list.find(
    (cat) =>
      String(cat.category_name || cat.name || '').toLowerCase() === 'adult',
  );
  return adult ? String(adult.category_id) : '';
}
