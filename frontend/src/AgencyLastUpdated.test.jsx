import { render, screen, within, waitFor, act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import AgencyLastUpdated, {
  FARES_PUBLISHED_EVENT,
} from './AgencyLastUpdated.jsx';
import {
  formatLastUpdated,
  isOutOfDate,
  parseLastUpdated,
} from './lastUpdated.js';

// Tests for the last-updated date table on Import Data (task #258). "Today" is Dec 8, 2026.

const fetchMock = vi.fn();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 8, 12, 0, 0));
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const rowFor = (agencyName) =>
  screen.getByRole('cell', { name: agencyName }).closest('tr');

describe('Last-updated date table (#258)', () => {
  it('lists the six agencies with Agency and Last updated columns', async () => {
    fetchMock.mockResolvedValueOnce(Response.json([]));
    render(<AgencyLastUpdated />);

    const table = await screen.findByRole('table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(['Agency', 'Last updated']);
    const agencies = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell')[0].textContent);
    expect(agencies).toEqual([
      'TTC',
      'GO Transit',
      'MiWay',
      'York Region Transit',
      'Brampton Transit',
      'Durham Region Transit',
    ]);
  });

  it('shows the date only, like "Dec 8, 2026", and does not mark recent dates', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json([
        { agency_id: 'ttc', last_updated: '2026-12-08' },
        { agency_id: 'miway', last_updated: '2026-11-08T15:30:00' },
      ]),
    );
    render(<AgencyLastUpdated />);

    await screen.findByRole('table');
    expect(within(rowFor('TTC')).getByText('Dec 8, 2026')).toBeInTheDocument();
    expect(rowFor('TTC')).not.toHaveTextContent('Out of date');
    // Exactly 30 days before today is not out of date yet.
    expect(rowFor('MiWay')).toHaveTextContent(/^MiWayNov 8, 2026$/);
  });

  it('marks a date more than 30 days before today as "Out of date"', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        agencies: [{ agency_id: 'yrt', last_updated: '2026-11-07' }],
      }),
    );
    render(<AgencyLastUpdated />);

    await screen.findByRole('table');
    expect(rowFor('York Region Transit')).toHaveTextContent(
      'Nov 7, 2026 Out of date',
    );
  });

  it('shows "Never" and "Out of date" when an agency has no date', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json([{ agency_id: 'gotransit', last_updated: null }]),
    );
    render(<AgencyLastUpdated />);

    await screen.findByRole('table');
    expect(rowFor('GO Transit')).toHaveTextContent('Never Out of date');
    expect(rowFor('Durham Region Transit')).toHaveTextContent(
      'Never Out of date',
    );
  });

  it('reloads the dates after a publish', async () => {
    fetchMock
      .mockResolvedValueOnce(
        Response.json([{ agency_id: 'ttc', last_updated: '2026-10-01' }]),
      )
      .mockResolvedValueOnce(
        Response.json([{ agency_id: 'ttc', last_updated: '2026-12-08' }]),
      );
    render(<AgencyLastUpdated />);

    await waitFor(() =>
      expect(rowFor('TTC')).toHaveTextContent('Oct 1, 2026 Out of date'),
    );

    act(() => {
      window.dispatchEvent(new Event(FARES_PUBLISHED_EVENT));
    });

    await waitFor(() =>
      expect(rowFor('TTC')).toHaveTextContent(/^TTCDec 8, 2026$/),
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("loads the dates from GET /api/admin/agencies, in the backend's format", async () => {
    // The same shape Ajani's route returns: agency_id, agency_name and last_updated (a timestamp or null).
    fetchMock.mockResolvedValueOnce(
      Response.json([
        {
          agency_id: 'ttc',
          agency_name: 'Toronto Transit Commission',
          last_updated: '2026-12-02T03:15:00.000Z',
        },
        {
          agency_id: 'yrt',
          agency_name: 'York Region Transit',
          last_updated: null,
        },
      ]),
    );
    render(<AgencyLastUpdated />);

    await screen.findByRole('table');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toMatch(
      /\/api\/admin\/agencies$/,
    );
    expect(rowFor('TTC')).toHaveTextContent(/^TTC(Dec 1|Dec 2), 2026$/);
    expect(rowFor('York Region Transit')).toHaveTextContent(
      'Never Out of date',
    );
  });

  it('shows a message when the dates cannot be loaded', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
    render(<AgencyLastUpdated />);

    expect(
      await screen.findByText(/Last-updated dates could not be loaded/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});

describe('last-updated date helpers (#258)', () => {
  const today = new Date(2026, 11, 8, 12);

  it('reads a plain date as that day, not the day before', () => {
    expect(formatLastUpdated(parseLastUpdated('2026-12-08'))).toBe(
      'Dec 8, 2026',
    );
  });

  it('treats missing or invalid dates as Never', () => {
    expect(formatLastUpdated(parseLastUpdated(null))).toBe('Never');
    expect(formatLastUpdated(parseLastUpdated(''))).toBe('Never');
    expect(formatLastUpdated(parseLastUpdated('not a date'))).toBe('Never');
  });

  it('is out of date after more than 30 days, or when Never', () => {
    expect(isOutOfDate(parseLastUpdated('2026-11-08'), today)).toBe(false);
    expect(isOutOfDate(parseLastUpdated('2026-11-07'), today)).toBe(true);
    expect(isOutOfDate(parseLastUpdated('2026-12-08'), today)).toBe(false);
    expect(isOutOfDate(null, today)).toBe(true);
  });
});
