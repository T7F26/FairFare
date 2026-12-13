import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import FareBreakdown from './FareBreakdown.jsx';

// Unit tests for See Transfer Cost: the transfer line on the Fare Breakdown screen.

const route = (fareBreakdown, totalFare) => ({
  agency_1: 'ttc',
  route_1: '1',
  depart_1: '08:00:00',
  arrive_1: '08:20:00',
  agency_2: 'miway',
  route_2: '3',
  depart_2: '08:30:00',
  arrive_2: '08:50:00',
  transfer_stop: 'Kipling Station',
  start_stop_name: 'Union Station',
  end_stop_name: 'Square One',
  fare_breakdown: fareBreakdown,
  total_fare: totalFare,
});

// The table rows as [label, amount] pairs.
function rows() {
  return within(screen.getByRole('table'))
    .getAllByRole('row')
    .map((row) => [
      within(row).getByRole('rowheader').textContent,
      within(row).getByRole('cell').textContent,
    ]);
}

describe('FareBreakdown transfer line', () => {
  it('shows a free TTC-to-MiWay transfer as "Free under One Fare"', () => {
    render(
      <FareBreakdown
        route={route(
          [
            { type: 'agency', agency_id: 'ttc', amount: 3.3 },
            {
              type: 'transfer',
              from_agency: 'ttc',
              to_agency: 'miway',
              amount: 0,
            },
          ],
          3.3,
        )}
      />,
    );

    expect(rows()).toEqual([
      ['TTC fare', '$3.30'],
      ['Transfer (TTC → MiWay)', 'Free under One Fare'],
      ['Total', '$3.30'],
    ]);
  });

  it('shows a charged transfer with its amount added to the total', () => {
    render(
      <FareBreakdown
        route={route(
          [
            { type: 'agency', agency_id: 'ttc', amount: 3.3 },
            {
              type: 'transfer',
              from_agency: 'ttc',
              to_agency: 'miway',
              amount: 3.5,
            },
          ],
          6.8,
        )}
      />,
    );

    expect(rows()).toEqual([
      ['TTC fare', '$3.30'],
      ['Transfer (TTC → MiWay)', '$3.50'],
      ['Total', '$6.80'],
    ]);
  });

  it('shows the One Fare discount as its own line on a TTC-to-GO trip', () => {
    render(
      <FareBreakdown
        route={route(
          [
            { type: 'agency', agency_id: 'ttc', amount: 3.3 },
            { type: 'agency', agency_id: 'gotransit', amount: 3.71 },
            {
              type: 'discount',
              description: 'One Fare Transfer Discount',
              amount: -3.3,
            },
          ],
          3.71,
        )}
      />,
    );

    expect(rows()).toContainEqual(['One Fare Transfer Discount', '-$3.30']);
    expect(rows()).toContainEqual(['Total', '$3.71']);
  });

  it('shows no transfer line on a TTC-only trip', () => {
    render(
      <FareBreakdown
        route={route([{ type: 'agency', agency_id: 'ttc', amount: 3.3 }], 3.3)}
      />,
    );

    expect(rows().map(([label]) => label)).toEqual(['TTC fare', 'Total']);
  });
});
