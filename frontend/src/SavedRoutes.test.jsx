import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import SavedRoutes from './SavedRoutes.jsx';
import App from './App.jsx';

// Tests for the See Saved Routes story: the screen (#312) and its messages (#314).

const fetchMock = vi.fn();

beforeEach(() => {
  localStorage.clear();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('Saved Routes screen (#312)', () => {
  it('lists each saved route as a card with start → destination and "Saved on"', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json([
        {
          journey_id: 1,
          start_name: 'Scarborough Town Centre',
          end_name: 'Union Station',
          added_at: '2026-12-09',
        },
        {
          journey_id: 2,
          start_name: 'Home',
          end_name: 'Centennial College Progress Campus',
          added_at: '2026-10-28T14:00:00',
        },
      ]),
    );
    render(<SavedRoutes authToken="abc123" />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Saved Routes' }),
    ).toBeInTheDocument();
    const cards = await screen.findAllByRole('article');
    expect(cards).toHaveLength(2);
    expect(
      within(cards[0]).getByRole('heading', {
        name: 'Scarborough Town Centre → Union Station',
      }),
    ).toBeInTheDocument();
    expect(
      within(cards[0]).getByText('Saved on Dec 9, 2026'),
    ).toBeInTheDocument();
    expect(
      within(cards[1]).getByText('Home → Centennial College Progress Campus'),
    ).toBeInTheDocument();
    expect(
      within(cards[1]).getByText('Saved on Oct 28, 2026'),
    ).toBeInTheDocument();
  });

  it('sends the login token when loading the list', async () => {
    fetchMock.mockResolvedValueOnce(Response.json([]));
    render(<SavedRoutes authToken="abc123" />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/favorites$/);
    expect(options.headers.Authorization).toBe('Bearer abc123');
  });
});

describe('Saved Routes messages (#314)', () => {
  it('shows "You have no saved routes" when the list is empty', async () => {
    fetchMock.mockResolvedValueOnce(Response.json([]));
    render(<SavedRoutes authToken="abc123" />);

    expect(
      await screen.findByText('You have no saved routes'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows an alert when the saved routes cannot be loaded', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
    render(<SavedRoutes authToken="abc123" />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Saved routes could not be loaded. Try again later.',
    );
    expect(
      screen.queryByText('You have no saved routes'),
    ).not.toBeInTheDocument();
  });

  it('shows the same alert when the request fails completely', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    render(<SavedRoutes authToken="abc123" />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Saved routes could not be loaded. Try again later.',
    );
  });
});

describe('Saved Routes in the shared menu (#312)', () => {
  const menu = () => screen.getByRole('navigation', { name: 'FairFare menu' });

  it('does not show "Saved Routes" when logged out', () => {
    render(<App />);

    expect(
      within(menu()).queryByRole('button', { name: 'Saved Routes' }),
    ).not.toBeInTheDocument();
    expect(
      within(menu()).getByRole('button', { name: 'Log in' }),
    ).toBeInTheDocument();
  });

  it('shows "Saved Routes" next to Log out when logged in and opens the screen', async () => {
    const user = userEvent.setup();
    localStorage.setItem('fairfare_auth_token', 'abc123');
    fetchMock.mockResolvedValue(Response.json([]));
    render(<App />);

    const buttons = within(menu())
      .getAllByRole('button')
      .map((button) => button.textContent);
    expect(buttons.slice(-2)).toEqual(['Saved Routes', 'Log out']);

    await user.click(
      within(menu()).getByRole('button', { name: 'Saved Routes' }),
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Saved Routes' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText('You have no saved routes'),
    ).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([url]) =>
        String(url).endsWith('/api/favorites'),
      ),
    ).toBe(true);
  });
});
