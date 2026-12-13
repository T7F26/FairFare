import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import FareBreakdown from './FareBreakdown.jsx';
import RouteResults from './RouteResults.jsx';

// Unit tests for See Fare per Agency and See Discount Amount (#90):
// the Fare Breakdown screen for a chosen route.

const route = (overrides) => ({
  agency_1: 'gotransit',
  route_1: 'LW',
  depart_1: '08:19:00',
  arrive_1: '08:34:00',
  agency_2: 'ttc',
  route_2: '97',
  depart_2: '08:35:00',
  arrive_2: '08:39:00',
  transfer_stop: 'Union Station GO',
  start_stop_name: 'Mimico GO',
  end_stop_name: 'King Station',
  ...overrides,
});

const goToTtc = route({
  fare_breakdown: [
    { agency_id: 'gotransit', amount: 3.71, type: 'agency' },
    { agency_id: 'ttc', amount: 3.3, type: 'agency' },
    {
      description: 'One Fare Transfer Discount',
      amount: -3.3,
      type: 'discount',
    },
  ],
  total_fare: 3.71,
});

const ttcOnly = route({
  agency_1: 'ttc',
  route_1: '511',
  agency_2: null,
  route_2: null,
  transfer_stop: null,
  fare_breakdown: [{ agency_id: 'ttc', amount: 3.3, type: 'agency' }],
  total_fare: 3.3,
});

const seniorTtcOnly = route({
  agency_1: 'ttc',
  route_1: '511',
  agency_2: null,
  route_2: null,
  transfer_stop: null,
  fare_breakdown: [
    { agency_id: 'ttc', amount: 3.3, type: 'agency' },
    {
      type: 'discount',
      kind: 'rider_category',
      category: 'Senior',
      description: 'Senior discount',
      amount: -0.66,
    },
  ],
  total_fare: 2.64,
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

describe('FareBreakdown', () => {
  it('shows separate GO Transit and TTC fare lines for a GO-to-TTC trip', () => {
    render(<FareBreakdown route={goToTtc} />);

    expect(rows()).toContainEqual(['GO Transit fare', '$3.71']);
    expect(rows()).toContainEqual(['TTC fare', '$3.30']);
  });

  it('shows the transfer discount and a total equal to the lines added up', () => {
    render(<FareBreakdown route={goToTtc} />);

    expect(rows()).toEqual([
      ['GO Transit fare', '$3.71'],
      ['TTC fare', '$3.30'],
      ['One Fare Transfer Discount', '-$3.30'],
      ['Total', '$3.71'],
    ]);
    const sum = goToTtc.fare_breakdown.reduce(
      (total, line) => total + line.amount,
      0,
    );
    expect(sum.toFixed(2)).toBe('3.71');
  });

  it('shows one TTC fare line for a TTC-only trip', () => {
    render(<FareBreakdown route={ttcOnly} />);

    expect(rows()).toEqual([
      ['TTC fare', '$3.30'],
      ['Total', '$3.30'],
    ]);
  });

  it('shows regular fare, Senior discount, and new total for a Senior rider', () => {
    render(<FareBreakdown route={seniorTtcOnly} />);

    expect(rows()).toEqual([
      ['TTC fare', '$3.30'],
      ['Senior discount', '-$0.66'],
      ['Total', '$2.64'],
    ]);

    const regularFare = seniorTtcOnly.fare_breakdown
      .filter((line) => line.type === 'agency')
      .reduce((total, line) => total + line.amount, 0);
    const discountAmount = Math.abs(
      seniorTtcOnly.fare_breakdown
        .filter((line) => line.type === 'discount')
        .reduce((total, line) => total + line.amount, 0),
    );

    expect((regularFare - discountAmount).toFixed(2)).toBe(
      seniorTtcOnly.total_fare.toFixed(2),
    );
  });

  it('hides Adult or zero-amount discount lines and shows no discount line for Adult', () => {
    const adultWithHiddenLine = route({
      agency_1: 'ttc',
      route_1: '511',
      agency_2: null,
      route_2: null,
      transfer_stop: null,
      fare_breakdown: [
        { agency_id: 'ttc', amount: 3.3, type: 'agency' },
        {
          type: 'discount',
          kind: 'rider_category',
          category: 'Adult',
          description: 'Adult discount',
          amount: 0,
        },
      ],
      total_fare: 3.3,
    });

    render(<FareBreakdown route={adultWithHiddenLine} />);

    expect(rows()).toEqual([
      ['TTC fare', '$3.30'],
      ['Total', '$3.30'],
    ]);
    expect(screen.queryByText(/adult discount/i)).toBeNull();
  });

  it('shows "Not available" when a fare is missing', () => {
    render(
      <FareBreakdown route={route({ fare_breakdown: [], total_fare: null })} />,
    );

    expect(rows()).toEqual([
      ['Fare data', 'Not available'],
      ['Total', 'Fare not available'],
    ]);
  });

  it('goes back to the route results', () => {
    const onBack = vi.fn();
    render(<FareBreakdown route={ttcOnly} onBack={onBack} />);

    fireEvent.click(
      screen.getByRole('button', { name: /back to route results/i }),
    );

    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('opens from the "See fare breakdown" button on a route card', () => {
    const onShowFareBreakdown = vi.fn();
    render(
      <RouteResults
        routes={[goToTtc]}
        onShowFareBreakdown={onShowFareBreakdown}
      />,
    );

    fireEvent.click(
      screen.getByRole('button', { name: /see fare breakdown/i }),
    );

    expect(onShowFareBreakdown).toHaveBeenCalledWith(goToTtc);
  });
});
