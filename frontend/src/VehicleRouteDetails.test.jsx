
import { describe, it, expect } from 'vitest';
import { render, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import RouteDetails from './RouteDetails.jsx';

// Unit tests for Issue #191: See Vehicle and Route Number.

const makeRoute = (changes = {}) => ({
  agency_1: 'ttc',
  type_1: 'Bus',
  route_1: '939',
  depart_1: '08:00:00',
  arrive_1: '08:20:00',

  agency_mid: null,
  type_mid: null,
  route_mid: null,

  agency_2: null,
  type_2: null,
  route_2: null,

  start_stop_name: 'Scarborough Centre Station',
  end_stop_name: 'Union Station',

  total_fare: 3.30,
  travel_time_minutes: 30,

  ...changes,
});

function getRides(container) {
  return Array.from(container.querySelectorAll('.ride-leg'));
}

// Check the complete text in a field, including text inside <strong>.
function expectField(ride, label, value) {
  const paragraphs = Array.from(ride.querySelectorAll('p'));

  const field = paragraphs.find(
    (paragraph) =>
      paragraph.querySelector('strong')?.textContent.trim() === `${label}:`
  );

  expect(field, `Missing field: ${label}`).toBeDefined();

  const actualText = field.textContent.replace(/\s+/g, ' ').trim();

  expect(actualText).toBe(`${label}: ${value}`);
}

describe('See Vehicle and Route Number - Issue #191', () => {
  it('shows TTC and GO Transit with their own vehicle types and route numbers', () => {
    const { container } = render(
      <RouteDetails
        route={makeRoute({
          agency_2: 'gotransit',
          type_2: 'Train',
          route_2: 'LW',
          depart_2: '08:25:00',
          arrive_2: '08:50:00',
          transfer_stop_1: 'Union Station',
        })}
      />
    );

    const rides = getRides(container);

    expect(rides).toHaveLength(2);

    expectField(rides[0], 'Agency', 'TTC');
    expectField(rides[0], 'Vehicle', 'Bus');
    expectField(rides[0], 'Route', '939');

    expectField(rides[1], 'Agency', 'GO Transit');
    expectField(rides[1], 'Vehicle', 'Train');
    expectField(rides[1], 'Route', 'LW');
  });

  it('shows the same agency for both rides of a TTC route', () => {
    const { container } = render(
      <RouteDetails
        route={makeRoute({
          agency_2: 'ttc',
          type_2: 'Subway train',
          route_2: '1',
          depart_2: '08:25:00',
          arrive_2: '08:50:00',
          transfer_stop_1: 'Finch Station',
        })}
      />
    );

    const rides = getRides(container);

    expect(rides).toHaveLength(2);

    expectField(rides[0], 'Agency', 'TTC');
    expectField(rides[1], 'Agency', 'TTC');

    expectField(rides[0], 'Vehicle', 'Bus');
    expectField(rides[1], 'Vehicle', 'Subway train');

    expectField(rides[0], 'Route', '939');
    expectField(rides[1], 'Route', '1');
  });

  it('shows agency, vehicle and route for the middle ride', () => {
    const { container } = render(
      <RouteDetails
        route={makeRoute({
          agency_mid: 'miway',
          type_mid: 'Bus',
          route_mid: '26',
          depart_mid: '08:25:00',
          arrive_mid: '08:45:00',

          agency_2: 'gotransit',
          type_2: 'Train',
          route_2: 'LW',
          depart_2: '08:55:00',
          arrive_2: '09:20:00',

          transfer_stop_1: 'Square One',
          transfer_stop_2: 'Port Credit GO',
        })}
      />
    );

    const rides = getRides(container);

    expect(rides).toHaveLength(3);

    expect(
      within(rides[0]).getByRole('heading', { name: 'Ride 1' })
    ).toBeInTheDocument();

    expect(
      within(rides[1]).getByRole('heading', { name: 'Middle Ride' })
    ).toBeInTheDocument();

    expect(
      within(rides[2]).getByRole('heading', { name: 'Final Ride' })
    ).toBeInTheDocument();

    expectField(rides[0], 'Agency', 'TTC');
    expectField(rides[0], 'Vehicle', 'Bus');
    expectField(rides[0], 'Route', '939');

    expectField(rides[1], 'Agency', 'MiWay');
    expectField(rides[1], 'Vehicle', 'Bus');
    expectField(rides[1], 'Route', '26');

    expectField(rides[2], 'Agency', 'GO Transit');
    expectField(rides[2], 'Vehicle', 'Train');
    expectField(rides[2], 'Route', 'LW');
  });

  it('shows Board at with the starting stop on the first ride', () => {
    const { container } = render(
      <RouteDetails route={makeRoute()} />
    );

    const rides = getRides(container);

    expect(rides).toHaveLength(1);

    expectField(
      rides[0],
      'Board at',
      'Scarborough Centre Station'
    );
  });

  it('shows Unknown when a vehicle type is missing', () => {
    const { container } = render(
      <RouteDetails
        route={makeRoute({
          type_1: null,
          agency_2: 'gotransit',
          type_2: null,
          route_2: 'LW',
        })}
      />
    );

    const rides = getRides(container);

    expect(rides).toHaveLength(2);

    expectField(rides[0], 'Vehicle', 'Unknown');
    expectField(rides[1], 'Vehicle', 'Unknown');
  });
});
