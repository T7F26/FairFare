// Rider Profile settings saved in this browser.
// Guests do not save their profile settings.

const SAVED_CATEGORY_KEY = 'fairfare.riderCategoryId';
const SAVED_PAYMENT_KEY = 'fairfare.paymentMethod';

export const PAYMENT_METHODS = [
  { value: 'presto', label: 'PRESTO tap' },
  { value: 'debit', label: 'Debit/credit tap' },
  { value: 'cash', label: 'Cash' },
];

// Searches use PRESTO tap until the rider saves a payment method.
export const DEFAULT_PAYMENT_METHOD = 'presto';

// The payment method the rider actually saved, or '' if none was saved yet (#163).
// The Rider Profile uses it so the dropdown starts on "Choose a payment method".
export function getChosenPaymentMethod() {
  try {
    const saved = localStorage.getItem(SAVED_PAYMENT_KEY);
    return PAYMENT_METHODS.some((method) => method.value === saved)
      ? saved
      : '';
  } catch {
    return '';
  }
}

// The saved rider category ID from the browser, or empty.
export function getSavedCategoryId() {
  try {
    return localStorage.getItem(SAVED_CATEGORY_KEY) || '';
  } catch {
    return '';
  }
}

// Saves the rider category ID in the browser.
export function saveCategoryId(categoryId) {
  try {
    localStorage.setItem(SAVED_CATEGORY_KEY, String(categoryId));
    return true;
  } catch {
    return false;
  }
}

// The saved payment method from the browser, or empty when none is saved.
export function getSavedPaymentMethod() {
  try {
    const saved = localStorage.getItem(SAVED_PAYMENT_KEY);

    if (PAYMENT_METHODS.some((method) => method.value === saved)) {
      return saved;
    }

    return DEFAULT_PAYMENT_METHOD;
  } catch {
    return DEFAULT_PAYMENT_METHOD;
  }
}

// Saves a valid payment method in the browser.
export function savePaymentMethod(paymentMethod) {
  if (!PAYMENT_METHODS.some((method) => method.value === paymentMethod)) {
    return false;
  }

  try {
    localStorage.setItem(SAVED_PAYMENT_KEY, paymentMethod);
    return true;
  } catch {
    return false;
  }
}

// The label for a payment method value.
export function getPaymentMethodLabel(paymentMethod) {
  return (
    PAYMENT_METHODS.find((method) => method.value === paymentMethod)?.label ||
    'PRESTO tap'
  );
}
