import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import FareTests from './FareTests.jsx';

// Unit tests for Run Fare Test (task #118): the Run and Run all buttons fill in the FairFare and Result columns.

const fetchMock = vi.fn();

const trip = (id, official) => ({
  test_id: id,
  origin_stop_name: 'Kipling Station',
  destination_stop_name: 'Union Station',
  category_name: 'Adult',
  payment_method: 1,
  official_fare: official,
  calculated_fare: null,
  result: null,
});

let savedTests;

beforeEach(() => {
  savedTests = [trip(1, '3.30'), trip(2, '4.00')];
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url, options = {}) => {
    if (url.includes('/api/rider-categories')) {
      return Response.json([{ category_id: 1, category_name: 'Adult' }]);
    }
    if (url.includes('/api/fare-tests/run-all')) {
      savedTests = savedTests.map((t) => ({
        ...t,
        calculated_fare: '3.30',
        result: t.official_fare === '3.30' ? 'Pass' : 'Fail',
      }));
      return Response.json({ results: savedTests });
    }
    const runOne = url.match(/\/api\/fare-tests\/(\d+)\/run$/);
    if (runOne && options.method === 'POST') {
      const id = Number(runOne[1]);
      savedTests = savedTests.map((t) =>
        t.test_id === id
          ? {
              ...t,
              calculated_fare: '3.30',
              result: t.official_fare === '3.30' ? 'Pass' : 'Fail',
            }
          : t,
      );
      return Response.json(savedTests.find((t) => t.test_id === id));
    }
    if (url.includes('/api/fare-tests')) return Response.json(savedTests);
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function rowFor(officialText) {
  return screen.getByText(officialText).closest('tr');
}

describe('Run Fare Test', () => {
  it('shows a Run button on each saved test trip and a Run all tests button', async () => {
    render(<FareTests />);

    await waitFor(() =>
      expect(
        screen.getAllByRole('button', { name: /^run test/i }),
      ).toHaveLength(2),
    );
    expect(
      screen.getByRole('button', { name: 'Run all tests' }),
    ).toBeInTheDocument();
  });

  it('running a trip with the right official fare shows Pass and the FairFare fare', async () => {
    render(<FareTests />);
    await screen.findByText('$3.30');

    fireEvent.click(
      within(rowFor('$3.30')).getByRole('button', { name: /^run test/i }),
    );

    const firstTrip = () => screen.getAllByRole('row')[1];
    await waitFor(() =>
      expect(within(firstTrip()).getByText('Pass')).toBeInTheDocument(),
    );
    expect(within(firstTrip()).getAllByText('$3.30')).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/fare-tests/1/run'),
      { method: 'POST' },
    );
    expect(
      within(rowFor('$4.00')).queryByText(/^Fail/),
    ).not.toBeInTheDocument();
  });

  it('running a trip with a wrong official fare shows Fail', async () => {
    render(<FareTests />);
    await screen.findByText('$4.00');

    fireEvent.click(
      within(rowFor('$4.00')).getByRole('button', { name: /^run test/i }),
    );

    await waitFor(() =>
      expect(
        within(rowFor('$4.00')).getByText(
          'Fail (FairFare: $3.30, Official: $4.00, Diff: $0.70)',
        ),
      ).toBeInTheDocument(),
    );
  });

  it('Run all tests gives every trip a result', async () => {
    render(<FareTests />);
    await screen.findByText('$4.00');

    fireEvent.click(screen.getByRole('button', { name: 'Run all tests' }));

    await waitFor(() => expect(screen.getByText('Pass')).toBeInTheDocument());
    expect(screen.getByText(/^Fail/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/fare-tests/run-all'),
      { method: 'POST' },
    );
  });

  it('shows a message when a run fails', async () => {
    render(<FareTests />);
    await screen.findByText('$4.00');
    fetchMock.mockImplementationOnce(
      async () => new Response('error', { status: 500 }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Run all tests' }));

    expect(
      await screen.findByText('Could not run the fare test.'),
    ).toBeInTheDocument();
  });
});
