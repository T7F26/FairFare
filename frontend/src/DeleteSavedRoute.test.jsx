import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import SavedRoutes, { SAVED_ROUTES_URL } from './SavedRoutes.jsx';

// Issue #328: unit tests for Delete Saved Route.

const savedRoutes = [
  {
    journey_id: 1,
    start_name: 'Scarborough Town Centre',
    start_lat: '43.775400',
    start_lon: '-79.258000',
    end_name: 'Union Station',
    end_lat: '43.645200',
    end_lon: '-79.380600',
    added_at: '2026-12-09T19:00:00Z',
  },
  {
    journey_id: 2,
    start_name: 'Square One Bus Terminal',
    start_lat: '43.593200',
    start_lon: '-79.642100',
    end_name: 'Kipling Station',
    end_lat: '43.637200',
    end_lon: '-79.536100',
    added_at: '2026-12-08T19:00:00Z',
  },
];

// The list request returns the given routes; the DELETE request returns deleteStatus.
function mockFetch(routes, deleteStatus = 204) {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (url, options) => {
      if (options?.method === 'DELETE') {
        return {
          ok: deleteStatus < 300,
          status: deleteStatus,
          json: async () => ({}),
        };
      }
      return { ok: true, status: 200, json: async () => routes };
    });
}

function deleteRequests(fetchMock) {
  return fetchMock.mock.calls.filter(
    ([, options]) => options?.method === 'DELETE',
  );
}

async function openConfirm(user, tripText) {
  const card = (await screen.findByText(new RegExp(tripText))).closest(
    'article',
  );
  await user.click(within(card).getByRole('button', { name: 'Delete' }));
  return card;
}

describe('Delete Saved Route', () => {
  afterEach(() => vi.restoreAllMocks());

  it('asks to confirm before deleting', async () => {
    const fetchMock = mockFetch(savedRoutes);
    const user = userEvent.setup();
    render(<SavedRoutes authToken="token-1" />);

    const card = await openConfirm(user, 'Scarborough Town Centre');

    expect(within(card).getByText('Delete this route?')).toBeInTheDocument();
    expect(deleteRequests(fetchMock)).toHaveLength(0);
  });

  it('deletes the route after Yes, delete and shows "Route deleted"', async () => {
    const fetchMock = mockFetch(savedRoutes);
    const user = userEvent.setup();
    render(<SavedRoutes authToken="token-1" />);

    const card = await openConfirm(user, 'Scarborough Town Centre');
    await user.click(within(card).getByRole('button', { name: 'Yes, delete' }));

    expect(await screen.findByText('Route deleted')).toBeInTheDocument();
    expect(
      screen.queryByText(/Scarborough Town Centre/),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/Square One Bus Terminal/)).toBeInTheDocument();

    const [[url, options]] = deleteRequests(fetchMock);
    expect(url).toBe(`${SAVED_ROUTES_URL}/1`);
    expect(options.headers.Authorization).toBe('Bearer token-1');
  });

  it('keeps the route and sends no request when Cancel is clicked', async () => {
    const fetchMock = mockFetch(savedRoutes);
    const user = userEvent.setup();
    render(<SavedRoutes authToken="token-1" />);

    const card = await openConfirm(user, 'Scarborough Town Centre');
    await user.click(within(card).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByText('Delete this route?')).not.toBeInTheDocument();
    expect(screen.getByText(/Scarborough Town Centre/)).toBeInTheDocument();
    expect(screen.queryByText('Route deleted')).not.toBeInTheDocument();
    expect(deleteRequests(fetchMock)).toHaveLength(0);
  });

  it('keeps the route and shows an error when the delete fails', async () => {
    mockFetch(savedRoutes, 500);
    const user = userEvent.setup();
    render(<SavedRoutes authToken="token-1" />);

    const card = await openConfirm(user, 'Scarborough Town Centre');
    await user.click(within(card).getByRole('button', { name: 'Yes, delete' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Route could not be deleted. Try again later.',
    );
    expect(screen.getByText(/Scarborough Town Centre/)).toBeInTheDocument();
  });

  it('shows "You have no saved routes" once after deleting the last route', async () => {
    mockFetch([savedRoutes[0]]);
    const user = userEvent.setup();
    render(<SavedRoutes authToken="token-1" />);

    const card = await openConfirm(user, 'Scarborough Town Centre');
    await user.click(within(card).getByRole('button', { name: 'Yes, delete' }));

    expect(await screen.findAllByText('You have no saved routes')).toHaveLength(
      1,
    );
    expect(screen.queryByText('Route deleted')).not.toBeInTheDocument();
  });

  it('does not list a deleted route after logging back in', async () => {
    mockFetch([savedRoutes[1]]);
    render(<SavedRoutes authToken="new-token" />);

    expect(
      await screen.findByText(/Square One Bus Terminal/),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Scarborough Town Centre/),
    ).not.toBeInTheDocument();
  });
});
