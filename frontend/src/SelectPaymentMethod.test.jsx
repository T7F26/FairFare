import {
  render,
  screen,
  waitFor,
  cleanup,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import RiderProfile from './RiderProfile.jsx';
import TripSearch from './TripSearch.jsx';

// Unit tests for Select Payment Method: choosing a payment method on the Rider Profile,
// and the search using it for the fare.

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
              center: [-79.53, 43.64],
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
              center: [-79.64, 43.59],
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
    if (url.includes('/api/rider-categories')) {
      return Response.json([
        { category_id: 1, category_name: 'Adult' },
        { category_id: 5, category_name: 'Senior' },
      ]);
    }
    if (url.includes('/api/search/routes'))
      return Response.json({ routes: [] });
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetchMock);
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
});

// Chooses a category and payment method on the Rider Profile and saves them.
async function saveProfile(user, category, payment) {
  render(<RiderProfile />);
  await screen.findByRole('option', { name: category });
  await user.selectOptions(screen.getByLabelText('Rider category'), category);
  await user.selectOptions(screen.getByLabelText('Payment method'), payment);
  await user.click(screen.getByRole('button', { name: 'Save' }));
}

// Fills in From and To on Find your trip, then clicks Search.
async function searchTrip(user) {
  await user.type(screen.getByLabelText('From'), 'Start');
  await user.click(await screen.findByText(/Start Point/i));
  await user.type(screen.getByLabelText('To'), 'End');
  await user.click(await screen.findByText(/End Point/i));
  await user.click(screen.getByRole('button', { name: /^Search$/i }));
}

// The payment_method sent with the last route search.
async function lastSearchPayment() {
  await waitFor(() =>
    expect(
      fetchMock.mock.calls.some(([url]) => url.includes('/api/search/routes')),
    ).toBe(true),
  );
  const call = fetchMock.mock.calls
    .filter(([url]) => url.includes('/api/search/routes'))
    .at(-1);
  return JSON.parse(call[1].body).payment_method;
}

describe('Select Payment Method', () => {
  it('lists PRESTO tap, debit/credit tap and cash', async () => {
    render(<RiderProfile />);

    const options = within(screen.getByLabelText('Payment method'))
      .getAllByRole('option')
      .map((option) => option.textContent);

    expect(options).toEqual(
      expect.arrayContaining(['PRESTO tap', 'Debit/credit tap', 'Cash']),
    );
  });

  it('shows PRESTO tap as the payment method after saving it', async () => {
    const user = userEvent.setup();
    await saveProfile(user, 'Adult', 'PRESTO tap');

    expect(await screen.findByText(/Payment method:/)).toHaveTextContent(
      'Payment method: PRESTO tap',
    );
  });

  it('keeps the saved payment method when the profile is opened again', async () => {
    const user = userEvent.setup();
    await saveProfile(user, 'Adult', 'Cash');
    cleanup();

    render(<RiderProfile />);

    expect(screen.getByText(/Payment method:/)).toHaveTextContent(
      'Payment method: Cash',
    );
    expect(screen.getByLabelText('Payment method')).toHaveValue('cash');
  });

  it('searches with PRESTO tap when that is saved', async () => {
    const user = userEvent.setup();
    await saveProfile(user, 'Adult', 'PRESTO tap');
    cleanup();

    render(<TripSearch />);
    await searchTrip(user);

    expect(await lastSearchPayment()).toBe('presto');
  });

  it('searches with cash after changing the payment method to Cash', async () => {
    const user = userEvent.setup();
    await saveProfile(user, 'Adult', 'Cash');
    cleanup();

    render(<TripSearch />);
    await searchTrip(user);

    expect(await lastSearchPayment()).toBe('cash');
  });

  it('a guest always searches with PRESTO tap', async () => {
    const user = userEvent.setup();
    await saveProfile(user, 'Adult', 'Cash');
    cleanup();

    render(<TripSearch isGuest />);
    await searchTrip(user);

    expect(await lastSearchPayment()).toBe('presto');
  });
});
