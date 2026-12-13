export const MISSING_REJECT_REASON_MESSAGE = 'Enter a reason for rejecting';

// A reject needs a reason; returns whether it is valid and the message to show.
export function validateRejectReason(reason) {
  if (typeof reason !== 'string' || reason.trim().length === 0) {
    return { valid: false, message: MISSING_REJECT_REASON_MESSAGE };
  }
  return { valid: true, message: '' };
}

// The message shown after Reject succeeds or fails.
export function formatRejectResultMessage(didSucceed) {
  return didSucceed
    ? { type: 'status', text: 'Fare rejected' }
    : { type: 'alert', text: 'Could not reject the change. Try again.' };
}
