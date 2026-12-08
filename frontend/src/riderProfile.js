
 // Rider Profile settings saved in this browser.
 // Guests do not save their profile settings.

const SAVED_CATEGORY_KEY = 'fairfare.riderCategoryId'
const SAVED_PAYMENT_KEY = 'fairfare.paymentMethod'

export const PAYMENT_METHODS = [
  { value: 'presto', label: 'PRESTO tap' },
  { value: 'debit', label: 'Debit/credit tap' },
  { value: 'cash', label: 'Cash' },
]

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

export function getSavedPaymentMethod() {
  try {
    const saved = localStorage.getItem(SAVED_PAYMENT_KEY)

    if (PAYMENT_METHODS.some((method) => method.value === saved)) {
      return saved
    }

    return 'presto'
  } catch {
    return 'presto'
  }
}

export function savePaymentMethod(paymentMethod) {
  if (!PAYMENT_METHODS.some((method) => method.value === paymentMethod)) {
    return false
  }

  try {
    localStorage.setItem(SAVED_PAYMENT_KEY, paymentMethod)
    return true
  } catch {
    return false
  }
}

export function getPaymentMethodLabel(paymentMethod) {
  return (
    PAYMENT_METHODS.find((method) => method.value === paymentMethod)?.label ||
    'PRESTO tap'
  )
}
