import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import TripSearch from './TripSearch.jsx';

// Clicking "Use my location" shows the right message under From (#221 + #222 + #223).

function mockGeolocation(handler) {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition: vi.fn(handler) },
  });
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json([])),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete navigator.geolocation;
});

describe('Use my location messages (#223)', () => {
  it('shows "Location access is off" when location is blocked', async () => {
    mockGeolocation((success, error) => error({ code: 1 }));
    const user = userEvent.setup();
    render(<TripSearch />);

    await user.click(screen.getByRole('button', { name: 'Use my location' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Location access is off - type your starting point',
    );
  });

  it('shows "Could not find your location" on a timeout', async () => {
    mockGeolocation((success, error) => error({ code: 3 }));
    const user = userEvent.setup();
    render(<TripSearch />);

    await user.click(screen.getByRole('button', { name: 'Use my location' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not find your location - type your starting point',
    );
  });

  it('shows the outside-the-GTA message for a location outside the GTA', async () => {
    // Ottawa
    mockGeolocation((success) =>
      success({ coords: { latitude: 45.4215, longitude: -75.6972 } }),
    );
    const user = userEvent.setup();
    render(<TripSearch />);

    await user.click(screen.getByRole('button', { name: 'Use my location' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Location is outside the GTA. FairFare only covers the GTA.',
    );
    expect(screen.getByLabelText('From')).toHaveValue('');
  });
});
