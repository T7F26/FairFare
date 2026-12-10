import { describe, it, expect } from 'vitest';
import { getDeleteRouteMessage } from './deleteRouteMessages.js';

describe('Delete Saved Route messages - Issue #327', () => {
  it('shows success message after deletion', () => {
    expect(getDeleteRouteMessage('success', 2))
      .toBe('Route deleted');
  });

  it('shows an error when deletion fails', () => {
    expect(getDeleteRouteMessage('error', 2))
      .toBe('Route could not be deleted. Try again later.');
  });

  it('shows no message when cancelled', () => {
    expect(getDeleteRouteMessage('cancel', 2))
      .toBe('');
  });

  it('shows empty state after deleting the last route', () => {
    expect(getDeleteRouteMessage('success', 0))
      .toBe('You have no saved routes');
  });
});
