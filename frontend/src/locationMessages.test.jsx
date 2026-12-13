import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  LOCATION_BLOCKED_MESSAGE,
  LOCATION_NOT_FOUND_MESSAGE,
  LOCATION_OUTSIDE_GTA_MESSAGE,
  getLocationErrorMessage,
} from './locationMessages.js';
import useLocationMessage from './useLocationMessage.js';

// Tests for the "Use my location" messages (Use Current Location story, task #223).

describe('location messages (#223)', () => {
  it('uses the exact texts from the task', () => {
    expect(LOCATION_BLOCKED_MESSAGE).toBe(
      'Location access is off - type your starting point',
    );
    expect(LOCATION_OUTSIDE_GTA_MESSAGE).toBe(
      'Location is outside the GTA. FairFare only covers the GTA.',
    );
    expect(LOCATION_NOT_FOUND_MESSAGE).toBe(
      'Could not find your location - type your starting point',
    );
  });

  it('shows the blocked message for permission denied (code 1)', () => {
    expect(getLocationErrorMessage({ code: 1, PERMISSION_DENIED: 1 })).toBe(
      LOCATION_BLOCKED_MESSAGE,
    );
  });

  it('shows the not-found message for no position (code 2), a timeout (code 3) or no error details', () => {
    expect(getLocationErrorMessage({ code: 2 })).toBe(
      LOCATION_NOT_FOUND_MESSAGE,
    );
    expect(getLocationErrorMessage({ code: 3 })).toBe(
      LOCATION_NOT_FOUND_MESSAGE,
    );
    expect(getLocationErrorMessage(undefined)).toBe(LOCATION_NOT_FOUND_MESSAGE);
  });
});

describe('useLocationMessage (#223)', () => {
  it('starts with no message', () => {
    const { result } = renderHook(() => useLocationMessage());
    expect(result.current.message).toBe('');
  });

  it('shows each message and clears it', () => {
    const { result } = renderHook(() => useLocationMessage());

    act(() => result.current.showError({ code: 1 }));
    expect(result.current.message).toBe(LOCATION_BLOCKED_MESSAGE);

    act(() => result.current.showOutsideGTA());
    expect(result.current.message).toBe(LOCATION_OUTSIDE_GTA_MESSAGE);

    act(() => result.current.showError({ code: 3 }));
    expect(result.current.message).toBe(LOCATION_NOT_FOUND_MESSAGE);

    act(() => result.current.showNotFound());
    expect(result.current.message).toBe(LOCATION_NOT_FOUND_MESSAGE);

    act(() => result.current.clear());
    expect(result.current.message).toBe('');
  });
});
