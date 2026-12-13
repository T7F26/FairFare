import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import RouteResults from './RouteResults.jsx';
import { calculateTripTravelTimeMinutes } from '../../backend/src/routeFare.js';
import { fireEvent } from '@testing-library/react';

// Unit tests for See Total Fare, See Travel Time, See Agencies Used, and Two-Transfer Middle Ride.

const route = (overrides) => ({
  agency_1: 'ttc',
  route_1: '1',
  depart_1: '08:05:00',
  arrive_1: '08:40:00',
  agency_2: null,
  route_2: null,
  depart_2: null,
  arrive_2: null,
  transfer_stop: null,
  start_stop_name: 'Finch Station',
  end_stop_name: 'Union Station',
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
      />,
    );

    const cards = screen.getAllByRole('article');
    expect(cards).toHaveLength(3);
    const fares = cards.map((card) =>
      within(card).getAllByLabelText('Total fare'),
    );
    expect(fares.map((list) => list.length)).toEqual([1, 1, 1]);
    expect(fares.map(([fare]) => fare.textContent)).toEqual([
      '$3.30',
      '$3.50',
      '$6.40',
    ]);
  });

  it('shows "Fare not available" when the route has no fare', () => {
    render(
      <RouteResults
        routes={[route({ total_fare: null }), route({ total_fare: undefined })]}
      />,
    );

    expect(
      screen.getAllByLabelText('Total fare').map((fare) => fare.textContent),
    ).toEqual(['Fare not available', 'Fare not available']);
  });

  it('shows $0.00 for a free fare', () => {
    render(
      <RouteResults routes={[route({ agency_1: 'miway', total_fare: 0 })]} />,
    );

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
      />,
    );

    const cards = screen.getAllByRole('article');
    const times = cards.map((card) =>
      within(card).getAllByLabelText('Travel time'),
    );
    expect(times.map((list) => list.length)).toEqual([1, 1, 1]);
    expect(times.map(([t]) => t.textContent)).toEqual([
      '35 min',
      '1 h 15 min',
      '2 h',
    ]);
  });

  it('formats a trip over an hour in "1 h 15 min" style and whole hours as "2 h"', () => {
    render(
      <RouteResults
        routes={[
          route({ travel_time_minutes: 75 }),
          route({ travel_time_minutes: 82 }),
          route({ travel_time_minutes: 120 }),
        ]}
      />,
    );

    expect(
      screen.getAllByLabelText('Travel time').map((t) => t.textContent),
    ).toEqual(['1 h 15 min', '1 h 22 min', '2 h']);
  });

  it('matches arrival minus departure for single-leg and multi-leg trips', () => {
    const singleLeg = {
      depart_1: '08:00:00',
      arrive_1: '08:45:00',
      arrive_2: null,
    };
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
      />,
    );

    expect(
      screen.getAllByLabelText('Travel time').map((t) => t.textContent),
    ).toEqual(['45 min', '1 h 15 min']);
  });

  it('shows "Time not available" when travel_time_minutes is missing', () => {
    render(
      <RouteResults
        routes={[
          route({ travel_time_minutes: null }),
          route({ travel_time_minutes: undefined }),
        ]}
      />,
    );

    expect(
      screen.getAllByLabelText('Travel time').map((t) => t.textContent),
    ).toEqual(['Time not available', 'Time not available']);
  });
});

function agencyLabels(card) {
  const list = within(card).getByRole('list', { name: 'Agencies used' });
  return within(list)
    .getAllByRole('listitem')
    .map((label) => label.textContent);
}

describe('RouteResults agencies used (#97)', () => {
  it('shows exactly one TTC label on a TTC-only route', () => {
    render(<RouteResults routes={[route()]} />);

    expect(agencyLabels(screen.getByRole('article'))).toEqual(['TTC']);
  });

  it.each([
    ['ttc', 'gotransit', ['TTC', 'GO Transit']],
    ['gotransit', 'ttc', ['GO Transit', 'TTC']],
  ])('shows %s to %s in travel order', (agency_1, agency_2, expectedLabels) => {
    render(
      <RouteResults routes={[route({ agency_1, agency_2, route_2: '2' })]} />,
    );

    expect(agencyLabels(screen.getByRole('article'))).toEqual(expectedLabels);
  });

  it('shows all three agencies in travel order on a two-transfer route card', () => {
    render(
      <RouteResults
        routes={[
          route({
            agency_1: 'ttc',
            route_1: '1',
            agency_mid: 'miway',
            route_mid: '26',
            agency_2: 'gotransit',
            route_2: 'LW',
          }),
        ]}
      />,
    );

    expect(agencyLabels(screen.getByRole('article'))).toEqual([
      'TTC',
      'MiWay',
      'GO Transit',
    ]);
  });

  it.each([
    ['first two', 'ttc'],
    ['last two', 'gotransit'],
  ])(
    'shows one label for the %s consecutive legs when they share an agency',
    (_legs, agency_mid) => {
      render(
        <RouteResults
          routes={[
            route({
              agency_1: 'ttc',
              route_1: '1',
              agency_mid,
              route_mid: '21',
              agency_2: 'gotransit',
              route_2: 'LW',
            }),
          ]}
        />,
      );

      expect(agencyLabels(screen.getByRole('article'))).toEqual([
        'TTC',
        'GO Transit',
      ]);
    },
  );

  it('keeps the agency labels associated with their individual route cards', () => {
    render(
      <RouteResults
        routes={[
          route({ route_1: '939' }),
          route({
            route_1: 'LW',
            agency_1: 'gotransit',
            route_2: '97',
            agency_2: 'ttc',
          }),
          route({ route_1: '103', agency_1: 'miway' }),
        ]}
      />,
    );

    const cards = screen.getAllByRole('article');
    expect(
      cards.map((card) => ({
        routeName: within(card).getByRole('heading', { level: 3 }).textContent,
        labels: agencyLabels(card),
      })),
    ).toEqual([
      { routeName: '939', labels: ['TTC'] },
      { routeName: 'LW then 97', labels: ['GO Transit', 'TTC'] },
      { routeName: '103', labels: ['MiWay'] },
    ]);
  });

  it('shows a single label for consecutive legs on different routes of the same agency', () => {
    render(
      <RouteResults routes={[route({ agency_2: 'ttc', route_2: '97' })]} />,
    );

    expect(agencyLabels(screen.getByRole('article'))).toEqual(['TTC']);
  });

  it.each([
    ['ttc', 'TTC'],
    ['gotransit', 'GO Transit'],
    ['miway', 'MiWay'],
    ['yrt', 'YRT'],
    ['brampton_transit', 'Brampton Transit'],
    ['durham_region_transit', 'Durham Region Transit'],
  ])('displays the human-readable label for %s', (agency_1, expectedLabel) => {
    render(<RouteResults routes={[route({ agency_1 })]} />);

    expect(agencyLabels(screen.getByRole('article'))).toEqual([expectedLabel]);
  });

  it('does not render an agency list when both agency values are missing', () => {
    render(
      <RouteResults
        routes={[route({ agency_1: undefined, agency_2: null })]}
      />,
    );

    const card = within(screen.getByRole('article'));
    expect(card.getByRole('heading', { name: '1' }).textContent).toBe('1');
    expect(card.queryByRole('list', { name: 'Agencies used' })).toBeNull();
  });

  it('shows the second agency without a placeholder when the first agency is empty', () => {
    render(
      <RouteResults
        routes={[route({ agency_1: '', agency_2: 'gotransit', route_2: 'LW' })]}
      />,
    );

    expect(agencyLabels(screen.getByRole('article'))).toEqual(['GO Transit']);
  });

  it('normalizes mixed-case IDs without changing their order', () => {
    render(
      <RouteResults
        routes={[
          route({ agency_1: 'TtC', agency_2: 'GoTrAnSiT', route_2: 'LW' }),
        ]}
      />,
    );

    expect(agencyLabels(screen.getByRole('article'))).toEqual([
      'TTC',
      'GO Transit',
    ]);
  });
});

describe('RouteResults two-transfer middle ride (#448)', () => {
  it('shows middle ride agency, route, departure, and arrival on a two-transfer route', () => {
    render(
      <RouteResults
        routes={[
          route({
            route_1: '3',
            agency_1: 'miway',
            depart_1: '08:07:00',
            arrive_1: '08:30:00',
            agency_mid: 'gotransit',
            route_mid: 'LW',
            depart_mid: '08:40:00',
            arrive_mid: '09:15:00',
            transfer_stop: 'Port Credit GO -> Union Station',
            agency_2: 'ttc',
            route_2: '1',
            depart_2: '09:36:24',
            arrive_2: '10:00:56',
          }),
        ]}
      />,
    );

    const card = screen.getByRole('article');
    expect(
      within(card).getByText('Middle agency:').parentElement.textContent,
    ).toContain('gotransit');
    expect(
      within(card).getByText('Middle route:').parentElement.textContent,
    ).toContain('LW');
    expect(
      within(card).getByText('Middle departure:').parentElement.textContent,
    ).toContain('08:40:00');
    expect(
      within(card).getByText('Middle arrival:').parentElement.textContent,
    ).toContain('09:15:00');
  });

  it('does not render middle ride details when middle ride fields are absent', () => {
    render(
      <RouteResults routes={[route({ route_2: '97', agency_2: 'ttc' })]} />,
    );

    expect(screen.queryByText('Middle route:')).toBeNull();
    expect(screen.queryByText('Middle departure:')).toBeNull();
    expect(screen.queryByText('Middle arrival:')).toBeNull();
  });
});
describe('RouteResults sorting', () => {
  const makeRoute = (id, fare, time) =>
    route({
      id,
      route_1: id,
      total_fare: fare,
      travel_time_minutes: time,
    });
  it('defaults to sorting by lowest fare when results open', () => {
    render(
      <RouteResults
        routes={[
          makeRoute('Expensive', 6.4, 20),
          makeRoute('Cheap', 3.3, 45),
          makeRoute('Middle', 4.0, 30),
        ]}
      />,
    );
    const cards = screen.getAllByRole('article');
    expect(cards[0]).toHaveTextContent('Cheap');
    expect(cards[1]).toHaveTextContent('Middle');
    expect(cards[2]).toHaveTextContent('Expensive');
  });
  it('sorts by lowest fare and uses time as a tie-breaker', () => {
    render(
      <RouteResults
        routes={[
          makeRoute('SlowTie', 3.3, 50),
          makeRoute('FastTie', 3.3, 40),
          makeRoute('Expensive', 6.4, 20),
        ]}
      />,
    );
    const cards = screen.getAllByRole('article');
    expect(cards[0]).toHaveTextContent('FastTie');
    expect(cards[1]).toHaveTextContent('SlowTie');
    expect(cards[2]).toHaveTextContent('Expensive');
  });
  it('sorts by shortest time when the dropdown is changed', () => {
    render(
      <RouteResults
        routes={[
          makeRoute('Cheap', 3.3, 45),
          makeRoute('Fast', 6.4, 20),
          makeRoute('Middle', 4.0, 30),
        ]}
      />,
    );
    fireEvent.change(screen.getByLabelText(/Sort by/i), {
      target: { value: 'shortest-time' },
    });
    const cards = screen.getAllByRole('article');
    expect(cards[0]).toHaveTextContent('Fast');
    expect(cards[1]).toHaveTextContent('Middle');
    expect(cards[2]).toHaveTextContent('Cheap');
  });
});

describe('Sort by Lowest Fare - Issue #102 additional tests', () => {
  const makeRoute = (id, fare, time) => ({
    id,
    agency_1: 'ttc',
    route_1: id,
    start_stop_name: 'Finch Station',
    end_stop_name: 'Union Station',
    total_fare: fare,
    travel_time_minutes: time,
  });

  const displayedOrder = () =>
    screen
      .getAllByRole('article')
      .map(
        (card) => within(card).getByRole('heading', { level: 3 }).textContent,
      );

  it('puts routes without a fare after routes with a fare', () => {
    render(
      <RouteResults
        routes={[
          makeRoute('Unknown', null, 10),
          makeRoute('Expensive', 6, 30),
          makeRoute('Cheap', 2, 40),
        ]}
      />,
    );

    expect(displayedOrder()).toEqual(['Cheap', 'Expensive', 'Unknown']);
  });

  it('puts routes with missing travel time last when fares are equal', () => {
    render(
      <RouteResults
        routes={[
          makeRoute('UnknownTime', 3.3, null),
          makeRoute('Slow', 3.3, 45),
          makeRoute('Fast', 3.3, 20),
        ]}
      />,
    );

    expect(displayedOrder()).toEqual(['Fast', 'Slow', 'UnknownTime']);
  });

  it('restores lowest-fare order after switching sorting options', () => {
    render(
      <RouteResults
        routes={[
          makeRoute('Cheap', 2, 50),
          makeRoute('Fast', 6, 10),
          makeRoute('Middle', 4, 30),
        ]}
      />,
    );

    const dropdown = screen.getByLabelText(/Sort by/i);

    expect(dropdown).toHaveValue('lowest-fare');
    expect(displayedOrder()).toEqual(['Cheap', 'Middle', 'Fast']);

    fireEvent.change(dropdown, {
      target: { value: 'shortest-time' },
    });

    expect(displayedOrder()).toEqual(['Fast', 'Middle', 'Cheap']);

    fireEvent.change(dropdown, {
      target: { value: 'lowest-fare' },
    });

    expect(displayedOrder()).toEqual(['Cheap', 'Middle', 'Fast']);
  });

  it('does not modify the original routes array when sorting', () => {
    const routes = [
      makeRoute('Expensive', 6, 20),
      makeRoute('Cheap', 2, 50),
      makeRoute('Middle', 4, 30),
    ];

    const originalOrder = routes.map((item) => item.id);

    render(<RouteResults routes={routes} />);

    expect(displayedOrder()).toEqual(['Cheap', 'Middle', 'Expensive']);
    expect(routes.map((item) => item.id)).toEqual(originalOrder);
  });
});

describe('Sort by Shortest Time - Issue #105', () => {
  const makeRoute = (id, fare, time) => ({
    id,
    agency_1: 'ttc',
    route_1: id,
    start_stop_name: 'Finch Station',
    end_stop_name: 'Union Station',
    total_fare: fare,
    travel_time_minutes: time,
  });

  const displayedOrder = () =>
    screen
      .getAllByRole('article')
      .map(
        (card) => within(card).getByRole('heading', { level: 3 }).textContent,
      );

  const chooseShortestTime = () => {
    fireEvent.change(screen.getByLabelText(/Sort by/i), {
      target: { value: 'shortest-time' },
    });
  };

  it('puts the fastest route first', () => {
    render(
      <RouteResults
        routes={[
          makeRoute('Slow', 2, 60),
          makeRoute('Fast', 6, 15),
          makeRoute('Middle', 4, 35),
        ]}
      />,
    );
    chooseShortestTime();

    expect(displayedOrder()).toEqual(['Fast', 'Middle', 'Slow']);
  });

  it('puts the cheaper route first when two routes take the same time', () => {
    render(
      <RouteResults
        routes={[
          makeRoute('PriceyTie', 6.4, 30),
          makeRoute('CheapTie', 3.3, 30),
          makeRoute('Slow', 2, 50),
        ]}
      />,
    );
    chooseShortestTime();

    expect(displayedOrder()).toEqual(['CheapTie', 'PriceyTie', 'Slow']);
  });

  it('puts a route without a fare after a priced route with the same time', () => {
    render(
      <RouteResults
        routes={[makeRoute('NoFare', null, 25), makeRoute('Priced', 3.3, 25)]}
      />,
    );
    chooseShortestTime();

    expect(displayedOrder()).toEqual(['Priced', 'NoFare']);
  });

  it('puts routes with missing travel time last', () => {
    render(
      <RouteResults
        routes={[
          makeRoute('UnknownTime', 1, null),
          makeRoute('Slow', 5, 45),
          makeRoute('Fast', 5, 20),
        ]}
      />,
    );
    chooseShortestTime();

    expect(displayedOrder()).toEqual(['Fast', 'Slow', 'UnknownTime']);
  });

  it('keeps the original order when time and fare are both equal', () => {
    render(
      <RouteResults
        routes={[makeRoute('First', 3.3, 30), makeRoute('Second', 3.3, 30)]}
      />,
    );
    chooseShortestTime();

    expect(displayedOrder()).toEqual(['First', 'Second']);
  });
});

describe('Cheapest Route Marked', () => {
  const cheapestRoute = (id, fare, time, isCheapest) => ({
    id,
    agency_1: 'ttc',
    route_1: id,
    start_stop_name: 'Scarborough Town Centre',
    end_stop_name: 'Union Station',
    total_fare: fare,
    travel_time_minutes: time,
    is_cheapest: isCheapest,
  });

  const cardFor = (routeName) =>
    screen
      .getAllByRole('article')
      .find(
        (card) =>
          within(card).getByRole('heading', { level: 3 }).textContent ===
          routeName,
      );

  it('shows "Cheapest" only on the route marked as cheapest', () => {
    render(
      <RouteResults
        routes={[
          cheapestRoute('Route 1', 3.3, 55, true),
          cheapestRoute('Route 2', 4.6, 42, false),
          cheapestRoute('Route 3', 5.1, 61, false),
        ]}
      />,
    );

    expect(screen.getAllByText('Cheapest')).toHaveLength(1);
    expect(
      within(cardFor('Route 1')).getByText('Cheapest'),
    ).toBeInTheDocument();
    expect(
      within(cardFor('Route 2')).queryByText('Cheapest'),
    ).not.toBeInTheDocument();
    expect(
      within(cardFor('Route 3')).queryByText('Cheapest'),
    ).not.toBeInTheDocument();
  });

  it('shows "Cheapest" on every route tied for the lowest fare', () => {
    render(
      <RouteResults
        routes={[
          cheapestRoute('Route A', 3.3, 55, true),
          cheapestRoute('Route B', 3.3, 40, true),
          cheapestRoute('Route C', 6.4, 30, false),
        ]}
      />,
    );

    expect(screen.getAllByText('Cheapest')).toHaveLength(2);
    expect(
      within(cardFor('Route C')).queryByText('Cheapest'),
    ).not.toBeInTheDocument();
  });

  it('shows no "Cheapest" label when no route is marked', () => {
    render(
      <RouteResults
        routes={[
          cheapestRoute('Route 1', 3.3, 55, false),
          cheapestRoute('Route 2', 4.6, 42, undefined),
        ]}
      />,
    );

    expect(screen.queryByText('Cheapest')).not.toBeInTheDocument();
  });

  it('keeps the label on the same route after sorting by shortest time', () => {
    render(
      <RouteResults
        routes={[
          cheapestRoute('Slow but cheap', 3.3, 55, true),
          cheapestRoute('Fast', 4.6, 20, false),
        ]}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Sort by/i), {
      target: { value: 'shortest-time' },
    });

    const headings = screen
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent);
    expect(headings).toEqual(['Fast', 'Slow but cheap']);
    expect(
      within(cardFor('Slow but cheap')).getByText('Cheapest'),
    ).toBeInTheDocument();
    expect(
      within(cardFor('Fast')).queryByText('Cheapest'),
    ).not.toBeInTheDocument();
  });

  it('does not change the route name in the heading', () => {
    render(<RouteResults routes={[cheapestRoute('Route 1', 3.3, 55, true)]} />);

    expect(
      screen.getByRole('heading', { level: 3, name: 'Route 1' }),
    ).toBeInTheDocument();
  });
});

describe('Sort by Fewest Transfers (#185)', () => {
  // Fare, travel time and transfer count produce three different orders.
  const direct = route({
    agency_1: 'gotransit',
    route_1: 'LE',
    depart_1: '08:03:00',
    arrive_1: '09:01:00',
    start_stop_name: 'Old Cummer GO',
    end_stop_name: 'Union Station GO',
    total_fare: 5.45,
    travel_time_minutes: 58,
  });
  const oneTransfer = route({
    route_1: '939',
    arrive_1: '08:30:00',
    agency_2: 'ttc',
    route_2: '1',
    depart_2: '08:35:00',
    arrive_2: '08:54:00',
    transfer_stop: 'Finch Station',
    total_fare: 3.3,
    travel_time_minutes: 49,
  });
  const twoTransfers = route({
    route_1: '85',
    arrive_1: '08:12:00',
    agency_mid: 'gotransit',
    route_mid: 'LE',
    depart_mid: '08:17:00',
    arrive_mid: '08:33:00',
    agency_2: 'ttc',
    route_2: '1',
    depart_2: '08:38:00',
    arrive_2: '08:44:00',
    transfer_stop: 'Agincourt GO -> Union Station',
    total_fare: 4.4,
    travel_time_minutes: 39,
  });

  const displayedOrder = () =>
    screen
      .getAllByRole('article')
      .map(
        (card) => within(card).getByRole('heading', { level: 3 }).textContent,
      );

  function sortMenu() {
    return screen.getByRole('combobox', { name: 'Sort by:' });
  }

  function chooseFewestTransfers() {
    const menu = sortMenu();
    const option = within(menu).getByRole('option', {
      name: 'Fewest transfers',
    });
    fireEvent.change(menu, { target: { value: option.value } });
    expect(menu).toHaveDisplayValue('Fewest transfers');
  }

  it('offers Fewest transfers in the sorting dropdown', () => {
    render(<RouteResults routes={[direct]} />);

    expect(
      within(sortMenu()).getByRole('option', { name: 'Fewest transfers' }),
    ).toBeEnabled();
  });

  it('shows the transfer count on each card from its route legs', () => {
    render(<RouteResults routes={[twoTransfers, direct, oneTransfer]} />);

    const labels = {
      LE: 'Direct',
      '939 then 1': '1 transfer',
      '85 then 1': '2 transfers',
    };
    const cards = screen.getAllByRole('article');
    expect(cards).toHaveLength(3);
    for (const card of cards) {
      const cardQueries = within(card);
      const title = cardQueries.getByRole('heading', { level: 3 }).textContent;
      expect(
        cardQueries.getByText(labels[title], { exact: true }),
      ).toBeInTheDocument();
    }
  });

  it('puts the more expensive direct route first, then one and two transfers', () => {
    render(<RouteResults routes={[twoTransfers, direct, oneTransfer]} />);

    expect(displayedOrder()).toEqual(['939 then 1', '85 then 1', 'LE']);
    chooseFewestTransfers();

    expect(displayedOrder()).toEqual(['LE', '939 then 1', '85 then 1']);
  });

  it('orders equal transfer counts by fare, from zero to missing', () => {
    // The fastest route is missing a fare and the slowest is free.
    const routes = [
      { ...oneTransfer, total_fare: null },
      {
        ...oneTransfer,
        route_1: '39',
        arrive_2: '09:00:00',
        total_fare: 4.25,
        travel_time_minutes: 55,
      },
      {
        ...oneTransfer,
        route_1: '199',
        arrive_2: '09:10:00',
        total_fare: 2.5,
        travel_time_minutes: 65,
      },
      {
        ...oneTransfer,
        route_1: '53',
        arrive_2: '09:20:00',
        total_fare: 0,
        travel_time_minutes: 75,
      },
    ];
    render(<RouteResults routes={routes} />);
    chooseFewestTransfers();

    expect(displayedOrder()).toEqual([
      '53 then 1',
      '199 then 1',
      '39 then 1',
      '939 then 1',
    ]);
  });

  it('restores Shortest time and Lowest fare order when switching away from Fewest transfers', () => {
    render(<RouteResults routes={[twoTransfers, direct, oneTransfer]} />);
    chooseFewestTransfers();

    fireEvent.change(sortMenu(), { target: { value: 'shortest-time' } });
    expect(sortMenu()).toHaveDisplayValue('Shortest time');
    expect(displayedOrder()).toEqual(['85 then 1', '939 then 1', 'LE']);

    chooseFewestTransfers();
    fireEvent.change(sortMenu(), { target: { value: 'lowest-fare' } });
    expect(sortMenu()).toHaveDisplayValue('Lowest fare');
    expect(displayedOrder()).toEqual(['939 then 1', '85 then 1', 'LE']);
  });

  it('leaves the input routes array in its original order', () => {
    const routes = Object.freeze([twoTransfers, direct, oneTransfer]);
    render(<RouteResults routes={routes} />);

    chooseFewestTransfers();

    expect(routes).toEqual([twoTransfers, direct, oneTransfer]);
  });
});

describe('See Taxi Estimate (#288)', () => {
  it('shows the taxi estimate range and label below the route cards', () => {
    render(
      <RouteResults
        routes={[route({ route_1: '1', total_fare: 3.3 })]}
        taxiEstimate={{ low: 42, high: 55 }}
      />,
    );

    expect(
      screen.getByText(/Taxi estimate: \$42(\.00)?\s*–\s*\$55(\.00)?/),
    ).toBeInTheDocument();
    expect(screen.getByText('Estimate - not a live price')).toBeInTheDocument();
  });

  it('hides the taxi estimate when taxiEstimate is null or absent', () => {
    const { rerender } = render(
      <RouteResults
        routes={[route({ route_1: '1', total_fare: 3.3 })]}
        taxiEstimate={null}
      />,
    );

    expect(screen.queryByText(/Taxi estimate:/i)).not.toBeInTheDocument();
    expect(
      screen.queryByText('Estimate - not a live price'),
    ).not.toBeInTheDocument();

    rerender(
      <RouteResults routes={[route({ route_1: '1', total_fare: 3.3 })]} />,
    );

    expect(screen.queryByText(/Taxi estimate:/i)).not.toBeInTheDocument();
    expect(
      screen.queryByText('Estimate - not a live price'),
    ).not.toBeInTheDocument();
  });
});
