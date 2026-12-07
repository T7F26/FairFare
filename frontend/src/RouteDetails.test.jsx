
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import '@testing-library/jest-dom';
import RouteDetails from './RouteDetails.jsx';

const makeRoute = (overrides = {}) => ({
  agency_1: 'ttc',
  route_1: '1',
  depart_1: '08:00:00',
  arrive_1: '08:30:00',

  agency_mid: null,
  route_mid: null,
  depart_mid: null,
  arrive_mid: null,

  agency_2: null,
  route_2: null,
  depart_2: null,
  arrive_2: null,

  transfer_stop: null,
  transfer_stop_1: null,
  transfer_stop_2: null,

  start_stop_name: 'Finch Station',
  end_stop_name: 'Union Station',
  total_fare: 3.30,

  ...overrides,
});

const getTransferStops = (container) =>
  Array.from(container.querySelectorAll('.transfer-stop'))
    .map((element) =>
      element.textContent.replace(/\s+/g, ' ').trim()
    );

describe('See Transfer Stop - Issue #197', () => {

  // TEST 1: No transfers
  it('shows no transfer stop for a direct route', () => {
    const { container } = render(
      <RouteDetails route={makeRoute()} />
    );

    expect(getTransferStops(container)).toEqual([]);
  });

  // TEST 2: One transfer
  it('shows one transfer stop between two rides', () => {
    const { container } = render(
      <RouteDetails
        route={makeRoute({
          agency_2: 'miway',
          route_2: '26',
          depart_2: '08:40:00',
          arrive_2: '09:10:00',
          transfer_stop_1: 'Square One',
        })}
      />
    );

    expect(getTransferStops(container)).toEqual([
      'Transfer at: Square One',
    ]);

    const text = container.textContent;

    expect(text.indexOf('Ride 1'))
      .toBeLessThan(text.indexOf('Square One'));

    expect(text.indexOf('Square One'))
      .toBeLessThan(text.indexOf('Second Ride'));
  });

  // TEST 3: Two transfers
  it('shows two transfer stops in the correct order', () => {
    const { container } = render(
      <RouteDetails
        route={makeRoute({
          agency_mid: 'miway',
          route_mid: '26',
          depart_mid: '08:40:00',
          arrive_mid: '09:05:00',

          agency_2: 'gotransit',
          route_2: 'LW',
          depart_2: '09:15:00',
          arrive_2: '09:40:00',

          transfer_stop_1: 'Square One',
          transfer_stop_2: 'Port Credit GO',
        })}
      />
    );

    expect(getTransferStops(container)).toEqual([
      'Transfer at: Square One',
      'Transfer at: Port Credit GO',
    ]);

    const text = container.textContent;

    expect(text.indexOf('Ride 1'))
      .toBeLessThan(text.indexOf('Square One'));

    expect(text.indexOf('Square One'))
      .toBeLessThan(text.indexOf('Middle Ride'));

    expect(text.indexOf('Middle Ride'))
      .toBeLessThan(text.indexOf('Port Credit GO'));

    expect(text.indexOf('Port Credit GO'))
      .toBeLessThan(text.indexOf('Final Ride'));
  });

});
