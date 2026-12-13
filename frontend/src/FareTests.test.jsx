import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import FareTests from './FareTests.jsx';
import { getOfficialFareMessage } from './fareTestForm.js';

// Unit tests for Enter Test Trip (task #112), with the form messages and fallback values from #111.

const fetchMock = vi.fn();

const STOPS = {
  union: { stop_id: 'UN', stop_name: 'Union Station' },
  stc: { stop_id: 'STC', stop_name: 'Scarborough Town Centre' },
};

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url, options = {}) => {
    if (url.includes('/api/rider-categories')) {
      // Adult is not first, so the test shows Adult is chosen on purpose.
      return Response.json([
        { category_id: 2, category_name: 'Youth' },
        { category_id: 1, category_name: 'Adult' },
        { category_id: 5, category_name: 'Senior' },
      ]);
    }
    if (url.includes('/api/fare-tests') && options.method === 'POST') {
      return Response.json({ test_id: 1 }, { status: 201 });
    }
    if (url.includes('/api/fare-tests')) return Response.json([]);
    if (url.includes('/api/stops/search')) {
      if (url.includes('Scar')) return Response.json([STOPS.stc]);
      if (url.includes('Union')) return Response.json([STOPS.union]);
      return Response.json([]);
    }
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// Labels work with the current form and with the prototype labels (From, To, Category, Payment, Add test trip).
const START = /^(start|from)$/i;
const DESTINATION = /^(destination|to)$/i;
const CATEGORY = /category/i;
const PAYMENT = /payment/i;
const OFFICIAL_FARE = /official fare/i;
const SAVE = /^(save|add test trip)$/i;

async function chooseStop(user, label, typed, stopName) {
  const input = screen.getByLabelText(label);
  await user.clear(input);
  await user.type(input, typed);
  await user.click(await screen.findByText(new RegExp(stopName)));
}

async function fillTrip(user, officialFare) {
  render(<FareTests />);
  await waitFor(() => expect(screen.getByLabelText(CATEGORY)).toHaveValue('1'));
  await chooseStop(user, START, 'Scar', 'Scarborough Town Centre');
  await chooseStop(user, DESTINATION, 'Union', 'Union Station');

  const fareInput = screen.getByLabelText(OFFICIAL_FARE);
  await user.clear(fareInput);
  if (officialFare !== '') {
    await user.type(fareInput, officialFare);
  }

  await user.click(screen.getByRole('button', { name: SAVE }));
}

const postCalls = () =>
  fetchMock.mock.calls.filter(
    ([, options]) => options && options.method === 'POST',
  );

describe('Enter Test Trip - unit tests (#112)', () => {
  it('saves a complete test trip', async () => {
    const user = userEvent.setup();
    await fillTrip(user, '3.30');

    expect(await screen.findByText('Test trip saved.')).toBeInTheDocument();
    await waitFor(() => expect(postCalls()).toHaveLength(1));
    expect(JSON.parse(postCalls()[0][1].body)).toEqual({
      origin_stop_id: 'STC',
      destination_stop_id: 'UN',
      category_id: 1,
      payment_method: 1,
      official_fare: 3.3,
    });
  });

  it('shows "Enter the official fare" when the official fare is empty', async () => {
    const user = userEvent.setup();
    await fillTrip(user, '');

    expect(
      await screen.findByText('Enter the official fare'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(OFFICIAL_FARE)).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(postCalls()).toHaveLength(0);
  });

  it('shows "Enter a fare in dollars and cents" when the official fare has letters', async () => {
    const user = userEvent.setup();
    await fillTrip(user, 'abc');

    expect(
      await screen.findByText('Enter a fare in dollars and cents'),
    ).toBeInTheDocument();
    expect(postCalls()).toHaveLength(0);
  });
});

describe('Enter Test Trip - fallback values (#111)', () => {
  it('starts with Adult and PRESTO chosen', async () => {
    render(<FareTests />);

    await waitFor(() =>
      expect(screen.getByLabelText(CATEGORY)).toHaveValue('1'),
    );
    expect(screen.getByLabelText(CATEGORY)).toHaveDisplayValue('Adult');
    expect(screen.getByLabelText(PAYMENT)).toHaveDisplayValue('PRESTO');
  });

  it('accepts dollars-and-cents amounts and rejects everything else', () => {
    expect(getOfficialFareMessage('3.30')).toBe('');
    expect(getOfficialFareMessage('$2.25')).toBe('');
    expect(getOfficialFareMessage('5')).toBe('');
    expect(getOfficialFareMessage('   ')).toBe('Enter the official fare');
    expect(getOfficialFareMessage('3.3a')).toBe(
      'Enter a fare in dollars and cents',
    );
    expect(getOfficialFareMessage('3.333')).toBe(
      'Enter a fare in dollars and cents',
    );
    expect(getOfficialFareMessage('-2')).toBe(
      'Enter a fare in dollars and cents',
    );
  });
});
