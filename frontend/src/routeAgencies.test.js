import { describe, expect, it } from 'vitest';
import getRouteAgencies from './routeAgencies.js';

// Unit tests for See Agencies Used: the agency labels for a route option, in the order they are ridden.

describe('getRouteAgencies', () => {
  it('shows TTC and GO Transit for a TTC-to-GO trip', () => {
    expect(
      getRouteAgencies({ agency_1: 'ttc', agency_2: 'gotransit' }),
    ).toEqual(['TTC', 'GO Transit']);
  });

  it('shows only TTC for a TTC-only trip', () => {
    expect(getRouteAgencies({ agency_1: 'ttc', agency_2: 'ttc' })).toEqual([
      'TTC',
    ]);
  });

  it('shows all three agencies of a 2-transfer trip in the order they are ridden', () => {
    const route = {
      agency_1: 'miway',
      agency_mid: 'gotransit',
      agency_2: 'ttc',
    };
    expect(getRouteAgencies(route)).toEqual(['MiWay', 'GO Transit', 'TTC']);
  });

  it('shows a repeated agency once when it is ridden twice in a row', () => {
    const route = {
      agency_1: 'miway',
      agency_mid: 'miway',
      agency_2: 'gotransit',
    };
    expect(getRouteAgencies(route)).toEqual(['MiWay', 'GO Transit']);
  });
});
