import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from '@testing-library/react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import TripSearch from './TripSearch.jsx';

const mockLocation = (success, error) => {
  vi.stubGlobal('navigator', {
    ...navigator,
    geolocation: {
      getCurrentPosition: vi.fn((onSuccess, onError) => {
        if (error) {
          onError({ code: 1, message: 'Permission denied' });
        } else {
          onSuccess({
            coords: {
              latitude: success.latitude,
              longitude: success.longitude,
            },
          });
        }
      }),
    },
  });
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Use Current Location - Issue #224', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_MAPBOX_TOKEN', 'test-token');
  });

  it('fills From when location is allowed', async () => {
    mockLocation({
      latitude: 43.6532,
      longitude: -79.3832,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          features: [
            {
              id: 'toronto',
              place_name: 'Toronto, Ontario',
              center: [-79.3832, 43.6532],
            },
          ],
        }),
      ),
    );

    render(<TripSearch />);

    fireEvent.click(screen.getByRole('button', { name: /use my location/i }));

    await waitFor(() => {
      expect(screen.getByLabelText('From')).not.toHaveValue('');
    });
  });

  it('shows an error when location permission is denied', async () => {
    mockLocation(null, true);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json([])),
    );

    render(<TripSearch />);

    fireEvent.click(screen.getByRole('button', { name: /use my location/i }));

    expect(
      await screen.findByText(/Location access is off/i),
    ).toBeInTheDocument();
  });

  it('rejects locations outside the GTA', async () => {
    mockLocation({
      latitude: 45.4215,
      longitude: -75.6972,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json([])),
    );

    render(<TripSearch />);

    fireEvent.click(screen.getByRole('button', { name: /use my location/i }));

    expect(await screen.findByText(/outside the GTA/i)).toBeInTheDocument();

    expect(screen.getByLabelText('From')).toHaveValue('');
  });
});
