import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import RouteResults from './RouteResults.jsx';
import { calculateTripTravelTimeMinutes } from '../../backend/src/routeFare.js';

// Unit tests for See Total Fare & See Travel Time.

const route = (overrides) => ({
  agency_1: 'ttc', route_1: '1', depart_1: '08:05:00', arrive_1: '08:40:00',
  agency_2: null, route_2: null, depart_2: null, arrive_2: null,
  transfer_stop: null, start_stop_name: 'Finch Station', end_stop_name: 'Union Station',
  travel_time_minutes: 35,
  ...overrides,
});

describe('RouteResults total fare', () => {
  it('shows one total fare in dollars and cents on every route option', () => {
    render(
      <RouteResults
        routes={[
          route({ route_1: '1', total_fare: 3.3 }),
          route({ route_1: '939', total_fare: 3.5 }),
          route({ route_1: 'LW', agency_1: 'gotransit', total_fare: 6.4 }),
        ]}
      />
    );

    const cards = screen.getAllByRole('article');
    expect(cards).toHaveLength(3);
    const fares = cards.map((card) => within(card).getAllByLabelText('Total fare'));
    expect(fares.map((list) => list.length)).toEqual([1, 1, 1]);
    expect(fares.map(([fare]) => fare.textContent)).toEqual(['$3.30', '$3.50', '$6.40']);
  });

  it('shows "Fare not available" when the route has no fare', () => {
    render(<RouteResults routes={[route({ total_fare: null }), route({ total_fare: undefined })]} />);

    expect(screen.getAllByLabelText('Total fare').map((fare) => fare.textContent))
      .toEqual(['Fare not available', 'Fare not available']);
  });

  it('shows $0.00 for a free fare', () => {
    render(<RouteResults routes={[route({ agency_1: 'miway', total_fare: 0 })]} />);

    expect(screen.getByLabelText('Total fare').textContent).toBe('$0.00');
  });

  it('formats a fare sent as text with two decimals', () => {
    render(<RouteResults routes={[route({ total_fare: '2.1' })]} />);

    expect(screen.getByLabelText('Total fare').textContent).toBe('$2.10');
  });
});

describe('RouteResults travel time (#93)', () => {
  it('shows a travel time on every route option', () => {
    render(
      <RouteResults
        routes={[
          route({ route_1: '1', travel_time_minutes: 35 }),
          route({ route_1: '939', travel_time_minutes: 75 }),
          route({ route_1: 'LW', travel_time_minutes: 120 }),
        ]}
      />
    );

    const cards = screen.getAllByRole('article');
    const times = cards.map((card) => within(card).getAllByLabelText('Travel time'));
    expect(times.map((list) => list.length)).toEqual([1, 1, 1]);
    expect(times.map(([t]) => t.textContent)).toEqual(['35 min', '1 h 15 min', '2 h']);
  });

  it('formats a trip over an hour in "1 h 15 min" style and whole hours as "2 h"', () => {
    render(
      <RouteResults
        routes={[
          route({ travel_time_minutes: 75 }),
          route({ travel_time_minutes: 82 }),
          route({ travel_time_minutes: 120 }),
        ]}
      />
    );

    expect(screen.getAllByLabelText('Travel time').map((t) => t.textContent)).toEqual([
      '1 h 15 min',
      '1 h 22 min',
      '2 h',
    ]);
  });

  it('matches arrival minus departure for single-leg and multi-leg trips', () => {
    const singleLeg = { depart_1: '08:00:00', arrive_1: '08:45:00', arrive_2: null };
    const multiLeg = {
      depart_1: '08:00:00',
      arrive_1: '08:30:00',
      depart_2: '08:40:00',
      arrive_2: '09:15:00',
    };

    const singleMins = calculateTripTravelTimeMinutes(singleLeg);
    const multiMins = calculateTripTravelTimeMinutes(multiLeg);

    expect(singleMins).toBe(45);
    expect(multiMins).toBe(75);

    render(
      <RouteResults
        routes={[
          route({ ...singleLeg, travel_time_minutes: singleMins }),
          route({
            ...multiLeg,
            agency_2: 'ttc',
            route_2: '1',
            travel_time_minutes: multiMins,
          }),
        ]}
      />
    );

    expect(screen.getAllByLabelText('Travel time').map((t) => t.textContent)).toEqual([
      '45 min',
      '1 h 15 min',
    ]);
  });

  it('shows "Time not available" when travel_time_minutes is missing', () => {
    render(
      <RouteResults
        routes={[
          route({ travel_time_minutes: null }),
          route({ travel_time_minutes: undefined }),
        ]}
      />
    );

    expect(screen.getAllByLabelText('Travel time').map((t) => t.textContent)).toEqual([
      'Time not available',
      'Time not available',
    ]);
  });
});