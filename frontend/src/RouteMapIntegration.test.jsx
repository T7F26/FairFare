import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import RouteDetails from './RouteDetails.jsx';

// Mock the map to avoid loading Leaflet in the test browser.
vi.mock('./RoutePathMap.jsx', () => ({
  default: ({ path }) => (
    <div data-testid="mock-route-map">
      {path.map((leg, index) => (
        <div key={index} data-testid="map-leg">
          {leg.points.length} points
        </div>
      ))}
      {path.length > 1 && (
        <div data-testid="transfer-marker">
          {path[0].stops.at(-1).stop_name}
        </div>
      )}
    </div>
  ),
}));

const route = {
  trip_1: 'T1',
  board_stop_1_id: 'A',
  alight_stop_1_id: 'B',
  board_stop_1_sequence: 1,
  alight_stop_1_sequence: 2,

  trip_2: 'T2',
  board_stop_2_id: 'B',
  alight_stop_2_id: 'C',
  board_stop_2_sequence: 3,
  alight_stop_2_sequence: 4,

  agency_1: 'ttc',
  agency_2: 'gotransit',
  route_1: '939',
  route_2: 'LW',
  start_stop_name: 'Scarborough Centre',
  end_stop_name: 'Union Station',
  transfer_stop: 'Kennedy Station',
  total_fare: 5.5,
};

const pathResponse = {
  legs: [
    {
      trip_id: 'T1',
      stops: [
        { stop_name: 'Scarborough Centre', stop_lat: 43.77, stop_lon: -79.25 },
        { stop_name: 'Kennedy Station', stop_lat: 43.73, stop_lon: -79.26 },
      ],
    },
    {
      trip_id: 'T2',
      stops: [
        { stop_name: 'Kennedy Station', stop_lat: 43.73, stop_lon: -79.26 },
        { stop_name: 'Union Station', stop_lat: 43.64, stop_lon: -79.38 },
      ],
    },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('See Route on Map - Issue #295', () => {
  it('opens the selected route map when View on map is clicked', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => pathResponse,
    });

    vi.stubGlobal('fetch', fetchMock);

    render(<RouteDetails route={route} />);

    expect(
      screen.getByRole('heading', { name: 'Route Details' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'View on map' }));

    expect(
      await screen.findByRole('heading', { name: 'Route Map' }),
    ).toBeInTheDocument();

    expect(await screen.findByTestId('mock-route-map')).toBeInTheDocument();

    expect(fetchMock).toHaveBeenCalledTimes(1);

    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.pathname).toBe('/api/route-path');
    expect(url.searchParams.get('legs')).toBe('T1:A:B:1:2,T2:B:C:3:4');
  });

  it('passes both route legs and transfer data to the map', async () => {
    const user = userEvent.setup();

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => pathResponse,
      }),
    );

    render(<RouteDetails route={route} />);

    await user.click(screen.getByRole('button', { name: 'View on map' }));

    expect(await screen.findAllByTestId('map-leg')).toHaveLength(2);

    expect(screen.getByTestId('transfer-marker')).toHaveTextContent(
      'Kennedy Station',
    );
  });

  it('shows an error instead of a map when the path is unavailable', async () => {
    const user = userEvent.setup();

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
      }),
    );

    render(<RouteDetails route={route} />);

    await user.click(screen.getByRole('button', { name: 'View on map' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This route does not have a map path available.',
    );

    expect(screen.queryByTestId('mock-route-map')).not.toBeInTheDocument();
  });
});
