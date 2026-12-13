import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import App from './App';
import TripSearch from './TripSearch';

// Unit tests for Continue as Guest: a guest can search right away, gets the Adult
// category unless they choose another one, and nothing is saved in the browser.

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
              center: [-79.38, 43.65],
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
              center: [-79.5, 43.7],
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
        { category_id: 2, category_name: 'Youth' },
        { category_id: 5, category_name: 'Senior' },
      ]);
    }
    if (url.includes('/api/search/routes'))
      return Response.json({ routes: [] });
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetchMock);
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
});

// Fills in From and To, then clicks Search.
async function searchTrip(user) {
  await user.type(screen.getByLabelText('From'), 'Start');
  await user.click(await screen.findByText(/Start Point/i));
  await user.type(screen.getByLabelText('To'), 'End');
  await user.click(await screen.findByText(/End Point/i));
  await user.click(screen.getByRole('button', { name: /^Search$/i }));
}

// The category_id sent with the last route search.
function lastSearchCategory() {
  const call = fetchMock.mock.calls
    .filter(([url]) => url.includes('/api/search/routes'))
    .at(-1);
  return JSON.parse(call[1].body).category_id;
}

describe('Continue as Guest', () => {
  it('opens Find your trip from "Continue as guest" without asking for an email', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getByRole('button', { name: /continue as guest/i }),
    );

    expect(screen.getByLabelText('From')).toBeInTheDocument();
    expect(screen.queryByLabelText(/email/i)).toBeNull();
  });

  it('uses the Adult category when a guest searches without choosing one', async () => {
    const user = userEvent.setup();
    render(<TripSearch isGuest />);

    await waitFor(() =>
      expect(screen.getByLabelText(/Rider category/i)).toHaveDisplayValue(
        'Adult',
      ),
    );
    await searchTrip(user);

    await waitFor(() => expect(lastSearchCategory()).toBe(1));
  });

  it('uses the Senior category for a search when the guest chooses it', async () => {
    const user = userEvent.setup();
    render(<TripSearch isGuest />);

    await waitFor(() =>
      expect(
        screen.getByRole('option', { name: 'Senior' }),
      ).toBeInTheDocument(),
    );
    await user.selectOptions(
      screen.getByLabelText(/Rider category/i),
      'Senior',
    );
    await searchTrip(user);

    await waitFor(() => expect(lastSearchCategory()).toBe(5));
  });

  it('saves nothing in the browser, so a new visit starts again with Adult', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<TripSearch isGuest />);

    await waitFor(() =>
      expect(
        screen.getByRole('option', { name: 'Senior' }),
      ).toBeInTheDocument(),
    );
    await user.selectOptions(
      screen.getByLabelText(/Rider category/i),
      'Senior',
    );
    await searchTrip(user);
    await waitFor(() => expect(lastSearchCategory()).toBe(5));

    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);

    // Closing and opening the app again (a fresh render) starts with Adult.
    unmount();
    render(<TripSearch isGuest />);
    await waitFor(() =>
      expect(screen.getByLabelText(/Rider category/i)).toHaveDisplayValue(
        'Adult',
      ),
    );
  });
});
