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
