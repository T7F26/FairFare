// The rider category saved on the Rider Profile screen (Select Rider Category story).
// FairFare has no accounts yet, so the profile is kept in this browser only.
// Guests never save anything here.

const SAVED_CATEGORY_KEY = 'fairfare.riderCategoryId'

export function getSavedCategoryId() {
  try {
    return localStorage.getItem(SAVED_CATEGORY_KEY) || ''
  } catch {
    return ''
  }
}

export function saveCategoryId(categoryId) {
  try {
    localStorage.setItem(SAVED_CATEGORY_KEY, String(categoryId))
    return true
  } catch {
    return false
  }
}

// The payment method saved on the Rider Profile (Select Payment Method story).
// "presto" = PRESTO tap, "debit" = debit/credit tap, "cash" = cash.
const SAVED_PAYMENT_KEY = 'fairfare.paymentMethod'
export const PAYMENT_METHODS = ['presto', 'debit', 'cash']
export const DEFAULT_PAYMENT_METHOD = 'presto'

export function getSavedPaymentMethod() {
  try {
    const saved = localStorage.getItem(SAVED_PAYMENT_KEY)
    return PAYMENT_METHODS.includes(saved) ? saved : DEFAULT_PAYMENT_METHOD
  } catch {
    return DEFAULT_PAYMENT_METHOD
  }
}

// The payment method the rider actually saved, or '' if none was saved yet.
// The Rider Profile uses this so the dropdown starts empty and "Choose a payment method" can show.
export function getChosenPaymentMethod() {
  try {
    const saved = localStorage.getItem(SAVED_PAYMENT_KEY)
    return PAYMENT_METHODS.includes(saved) ? saved : ''
  } catch {
    return ''
  }
}

export function savePaymentMethod(method) {
  if (!PAYMENT_METHODS.includes(method)) return false
  try {
    localStorage.setItem(SAVED_PAYMENT_KEY, method)
    return true
  } catch {
    return false
  }
}
