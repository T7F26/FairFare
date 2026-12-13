import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import TripSearch from './TripSearch.jsx';

// Search Saved Route Again (#320): savedTrip fills From and To and searches right away.

const fetchMock = vi.fn();

// A saved route as GET /api/favorites returns it (the database sends coordinates as text).
const savedTrip = {
  start: {
    name: 'Scarborough Town Centre',
    lat: '43.775400',
    lon: '-79.258000',
  },
  end: { name: 'Union Station', lat: '43.645200', lon: '-79.380600' },
};

const route = {
  route_1: '38',
  agency_1: 'ttc',
  start_stop_name: 'Scarborough Town Centre',
  end_stop_name: 'Union Station',
  total_fare: 3.3,
  travel_time_minutes: 42,
};

const searchCalls = () =>
  fetchMock.mock.calls.filter(([url]) =>
    String(url).includes('/api/search/routes'),
  );
const suggestionCalls = () =>
  fetchMock.mock.calls.filter(
    ([url]) =>
      String(url).includes('/api/stops/search') ||
      String(url).includes('mapbox'),
  );

beforeEach(() => {
  localStorage.clear();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url) => {
    if (String(url).includes('/api/rider-categories')) {
      return Response.json([
        { category_id: 1, category_name: 'Adult' },
        { category_id: 5, category_name: 'Senior' },
      ]);
    }
    if (String(url).includes('/api/search/routes')) {
      return Response.json({ routes: [route], taxi_estimate: null });
    }
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('TripSearch with a saved trip (#320)', () => {
  it('puts the saved start and destination in From and To without opening suggestions', async () => {
    render(<TripSearch savedTrip={savedTrip} />);

    expect(screen.getByLabelText('From')).toHaveValue(
      'Scarborough Town Centre',
    );
    expect(screen.getByLabelText('To')).toHaveValue('Union Station');
    await waitFor(() => expect(searchCalls()).toHaveLength(1));
    // Give the suggestion search time to start if it were going to.
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(suggestionCalls()).toHaveLength(0);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('leaves Departure Time empty ("Now") and searches once right away with the saved places', async () => {
    render(<TripSearch savedTrip={savedTrip} />);

    expect(screen.getByLabelText('Departure Time')).toHaveValue('');
    expect(screen.getByText('Now')).toBeInTheDocument();

    await waitFor(() => expect(searchCalls()).toHaveLength(1));
    const body = JSON.parse(searchCalls()[0][1].body);
    expect(body).toMatchObject({
      start_lat: 43.7754,
      start_lon: -79.258,
      end_lat: 43.6452,
      end_lon: -79.3806,
    });
    expect(body).not.toHaveProperty('departure_time');
    // No saved fares are sent: the backend uses today's fares.
    expect(body).not.toHaveProperty('total_fare');

    // Route Results opens without clicking Search.
    expect(await screen.findAllByRole('article')).toHaveLength(1);
  });

  it("uses the rider's saved category in the automatic search", async () => {
    localStorage.setItem('fairfare.riderCategoryId', '5');
    render(<TripSearch savedTrip={savedTrip} />);

    await waitFor(() => expect(searchCalls()).toHaveLength(1));
    expect(JSON.parse(searchCalls()[0][1].body).category_id).toBe(5);
  });

  it('runs the automatic search only once', async () => {
    const { rerender } = render(<TripSearch savedTrip={savedTrip} />);
    await waitFor(() => expect(searchCalls()).toHaveLength(1));

    rerender(<TripSearch savedTrip={savedTrip} authToken="abc" />);
    await screen.findAllByRole('article');

    expect(searchCalls()).toHaveLength(1);
  });

  it('searches the saved trip again when Search is clicked, the same as before', async () => {
    const user = userEvent.setup();
    render(<TripSearch savedTrip={savedTrip} />);
    await waitFor(() => expect(searchCalls()).toHaveLength(1));

    await user.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() => expect(searchCalls()).toHaveLength(2));
    expect(JSON.parse(searchCalls()[1][1].body)).toMatchObject({
      start_lat: 43.7754,
      end_lat: 43.6452,
    });
    await screen.findAllByRole('article');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('does not search on its own without a saved trip', async () => {
    render(<TripSearch />);

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([url]) =>
          String(url).includes('/api/rider-categories'),
        ),
      ).toBe(true),
    );
    expect(searchCalls()).toHaveLength(0);
    expect(screen.getByLabelText('From')).toHaveValue('');
    expect(screen.getByLabelText('To')).toHaveValue('');
  });
});

describe('Search again from Saved Routes, through the app (#319 + #320)', () => {
  it('opens Find your trip filled in, searches once, and does not search again from the menu', async () => {
    const { default: App } = await import('./App.jsx');
    const user = userEvent.setup();
    localStorage.setItem('fairfare_auth_token', 'abc123');
    fetchMock.mockImplementation(async (url) => {
      const address = String(url);
      if (address.includes('/api/favorites')) {
        return Response.json([
          {
            journey_id: 1,
            start_name: 'Scarborough Town Centre',
            start_lat: '43.775400',
            start_lon: '-79.258000',
            end_name: 'Union Station',
            end_lat: '43.645200',
            end_lon: '-79.380600',
            added_at: '2026-12-09',
          },
        ]);
      }
      if (address.includes('/api/search/routes')) {
        return Response.json({ routes: [route], taxi_estimate: null });
      }
      return Response.json([]);
    });
    render(<App />);

    const menu = screen.getByRole('navigation', { name: 'FairFare menu' });
    await user.click(
      within(menu).getByRole('button', { name: 'Saved Routes' }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Search again' }),
    );

    expect(screen.getByLabelText('From')).toHaveValue(
      'Scarborough Town Centre',
    );
    expect(screen.getByLabelText('To')).toHaveValue('Union Station');
    await waitFor(() => expect(searchCalls()).toHaveLength(1));
    expect(await screen.findAllByRole('article')).toHaveLength(1);

    // Opening Find a trip from the menu starts empty and does not search on its own.
    await user.click(
      within(menu).getByRole('button', { name: 'Saved Routes' }),
    );
    await user.click(within(menu).getByRole('button', { name: 'Find a trip' }));
    expect(screen.getByLabelText('From')).toHaveValue('');
    expect(screen.getByLabelText('To')).toHaveValue('');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(searchCalls()).toHaveLength(1);
  });
});
