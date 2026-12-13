import { render, screen, within, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import TripSearch from './TripSearch.jsx';
import RouteDetails from './RouteDetails.jsx';

// Unit tests for Select a Route: Select opens Route Details, Back keeps the sort order,
// and selecting another route shows that route.

// Cheapest route is slower, so "Lowest fare" and "Shortest time" give different orders.
const ROUTES = [
  {
    agency_1: 'ttc',
    route_1: '939',
    depart_1: '08:00:00',
    arrive_1: '08:51:13',
    agency_2: 'ttc',
    route_2: '1',
    depart_2: '08:51:19',
    arrive_2: '09:22:19',
    transfer_stop: 'Finch Ave East at Willowdale Ave',
    start_stop_name: 'Scarborough Centre Station',
    end_stop_name: 'Union Station',
    total_fare: 3.3,
    travel_time_minutes: 82,
  },
  {
    agency_1: 'gotransit',
    route_1: 'LE',
    depart_1: '08:25:00',
    arrive_1: '08:47:00',
    start_stop_name: 'Scarborough GO',
    end_stop_name: 'Union Station GO',
    total_fare: 3.71,
    travel_time_minutes: 22,
  },
];

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url) => {
    if (url.includes('geocoding/v5/mapbox.places')) {
      if (url.includes('Start')) {
        return Response.json({
          features: [
            {
              id: '1',
              place_name: 'Start Point',
              center: [-79.25, 43.77],
              relevance: 1,
            },
          ],
        });
      }
      if (url.includes('End')) {
        return Response.json({
          features: [
            {
              id: '2',
              place_name: 'End Point',
              center: [-79.38, 43.645],
              relevance: 1,
            },
          ],
        });
      }
      return Response.json({ features: [] });
    }
    if (url.includes('search/searchbox/v1/forward'))
      return Response.json({ features: [] });
    if (url.includes('stops/search')) return Response.json([]);
    if (url.includes('/api/rider-categories'))
      return Response.json([{ category_id: 1, category_name: 'Adult' }]);
    if (url.includes('/api/search/routes'))
      return Response.json({ routes: ROUTES });
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetchMock);
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
});

async function searchTrip(user) {
  await user.type(screen.getByLabelText('From'), 'Start');
  await user.click(await screen.findByText(/Start Point/i));
  await user.type(screen.getByLabelText('To'), 'End');
  await user.click(await screen.findByText(/End Point/i));
  await user.click(screen.getByRole('button', { name: /^Search$/i }));
  await screen.findAllByRole('button', { name: 'Select Route' });
}

// The headings of the route cards, top to bottom.
const cardHeadings = () =>
  screen
    .getAllByRole('article')
    .map((card) => within(card).getByRole('heading').textContent);

describe('Select a Route', () => {
  it('opens Route Details for the route whose Select Route button is clicked', async () => {
    const user = userEvent.setup();
    render(<TripSearch />);
    await searchTrip(user);

    // Lowest fare first: the $3.30 TTC route is the first card.
    await user.click(
      screen.getAllByRole('button', { name: 'Select Route' })[0],
    );

    expect(
      screen.getByRole('heading', { name: 'Route Details' }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText('Scarborough Centre Station').length,
    ).toBeGreaterThan(0);
    expect(screen.getByText('$3.30')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Select Route' })).toBeNull();
  });

  it('goes back to Route Results with the same sort order', async () => {
    const user = userEvent.setup();
    render(<TripSearch />);
    await searchTrip(user);

    await user.selectOptions(
      screen.getByLabelText('Sort by:'),
      'shortest-time',
    );
    const shortestFirst = cardHeadings();
    expect(shortestFirst[0]).toMatch(/LE/);

    await user.click(
      screen.getAllByRole('button', { name: 'Select Route' })[0],
    );
    await user.click(screen.getByRole('button', { name: /Back/ }));

    expect(screen.getByLabelText('Sort by:')).toHaveValue('shortest-time');
    expect(cardHeadings()).toEqual(shortestFirst);
  });

  it('keeps Fewest transfers selected after returning from Route Details (#185)', async () => {
    const user = userEvent.setup();
    render(<TripSearch />);
    await searchTrip(user);

    const sortSelect = screen.getByRole('combobox', { name: 'Sort by:' });
    await user.selectOptions(sortSelect, 'fewest-transfers');
    expect(sortSelect).toHaveDisplayValue('Fewest transfers');
    const headingsBeforeDetails = cardHeadings();

    const card = screen
      .getByRole('heading', { name: 'LE', level: 3 })
      .closest('article');
    await user.click(
      within(card).getByRole('button', { name: 'Select Route' }),
    );
    expect(
      screen.getByRole('heading', { name: 'Route Details' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Back/ }));

    expect(
      screen.getByRole('combobox', { name: 'Sort by:' }),
    ).toHaveDisplayValue('Fewest transfers');
    expect(cardHeadings()).toEqual(headingsBeforeDetails);
  });

  it('shows the newly selected route after going back and selecting another one', async () => {
    const user = userEvent.setup();
    render(<TripSearch />);
    await searchTrip(user);

    await user.click(
      screen.getAllByRole('button', { name: 'Select Route' })[0],
    );
    expect(screen.getAllByText('Scarborough Centre Station')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: /Back/ }));

    await user.click(
      screen.getAllByRole('button', { name: 'Select Route' })[1],
    );

    expect(
      screen.getByRole('heading', { name: 'Route Details' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Scarborough GO')).toHaveLength(2);
    expect(screen.getByText('$3.71')).toBeInTheDocument();
    expect(screen.queryByText('Scarborough Centre Station')).toBeNull();
  });
});

describe('RouteDetails', () => {
  it('shows each ride, including the middle ride of a two-transfer route', () => {
    render(
      <RouteDetails
        route={{
          agency_1: 'miway',
          route_1: '3',
          depart_1: '08:07:00',
          arrive_1: '08:12:00',
          agency_mid: 'gotransit',
          route_mid: '19',
          depart_mid: '08:45:00',
          arrive_mid: '09:34:00',
          agency_2: 'ttc',
          route_2: '1',
          depart_2: '09:35:05',
          arrive_2: '09:58:25',
          start_stop_name: 'Kariya Gate',
          end_stop_name: 'TMU Station',
          total_fare: 3.5,
          travel_time_minutes: 111,
        }}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Ride 1' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Middle Ride' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Final Ride' }),
    ).toBeInTheDocument();
    expect(screen.getByText('08:45:00')).toBeInTheDocument();
    expect(screen.getByText('1 h 51 min')).toBeInTheDocument();
  });

  it('shows only one ride for a direct route', () => {
    render(
      <RouteDetails
        route={{
          agency_1: 'gotransit',
          route_1: 'LW',
          depart_1: '08:17:00',
          arrive_1: '08:32:00',
          start_stop_name: 'Union Station GO',
          end_stop_name: 'Mimico GO',
          total_fare: 3.71,
          travel_time_minutes: 15,
        }}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Ride 1' })).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', {
        name: /Middle Ride|Second Ride|Final Ride/,
      }),
    ).toBeNull();
  });

  it('calls onBack when Back is clicked', async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    render(<RouteDetails route={ROUTES[1]} onBack={onBack} />);

    await user.click(screen.getByRole('button', { name: /Back/ }));

    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
