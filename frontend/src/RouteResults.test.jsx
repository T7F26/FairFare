import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import RouteResults from './RouteResults.jsx';

// Unit tests for See Total Fare: the total fare shown on each route option.

const route = (overrides) => ({
  agency_1: 'ttc', route_1: '1', depart_1: '08:05:00', arrive_1: '08:40:00',
  agency_2: null, route_2: null, depart_2: null, arrive_2: null,
  transfer_stop: null, start_stop_name: 'Finch Station', end_stop_name: 'Union Station',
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
