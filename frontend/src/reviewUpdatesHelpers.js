export const MISSING_REJECT_REASON_MESSAGE = 'Enter a reason for rejecting'

export function validateRejectReason(reason) {
  if (typeof reason !== 'string' || reason.trim().length === 0) {
    return { valid: false, message: MISSING_REJECT_REASON_MESSAGE }
  }
  return { valid: true, message: '' }
}

export function formatRejectResultMessage(didSucceed) {
  return didSucceed
    ? { type: 'status', text: 'Fare rejected' }
    : { type: 'alert', text: 'Could not reject the change. Try again.' }
}
