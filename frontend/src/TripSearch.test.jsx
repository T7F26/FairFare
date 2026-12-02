
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import TripSearch from './TripSearch';

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () =>
    Response.json({ features: [] })
  );
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  cleanup();
});

// Mock the three autocomplete requests:
// Mapbox addresses, backend stops, and Mapbox POIs.
function mockLocation(id, name, center = [-79.38, 43.65]) {
  fetchMock
    .mockResolvedValueOnce(
      Response.json({
        features: [
          {
            id,
            place_name: name,
            center,
          },
        ],
      })
    )
    .mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json({ features: [] }));
}

// Select two different locations for a trip search.
async function selectTwoLocations(user) {
  mockLocation('start1', 'Toronto City Hall', [-79.384, 43.653]);

  await user.type(screen.getByLabelText('From'), 'Toronto City Hall');

  const fromSuggestion = await screen.findByText('Toronto City Hall');
  await user.click(fromSuggestion);

  mockLocation('dest1', 'Union Station', [-79.38, 43.65]);

  await user.type(screen.getByLabelText('To'), 'Union');

  const toSuggestion = await screen.findByText('Union Station');
  await user.click(toSuggestion);
}

describe('Trip Search Validation - Issue #68', () => {
  it('searches when both starting point and destination are selected', async () => {
    const user = userEvent.setup();

    render(<TripSearch />);

    await selectTwoLocations(user);

    expect(screen.getByLabelText('From')).toHaveValue(
      'Toronto City Hall'
    );

    expect(screen.getByLabelText('To')).toHaveValue(
      'Union Station'
    );

    // Mock a successful route-search response.
    fetchMock.mockResolvedValueOnce(
      Response.json({
        routes: [
          {
            route_id: 'route1',
            route_name: 'Sample Route',
          },
        ],
      })
    );

    await user.click(
      screen.getByRole('button', { name: /^Search$/i })
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/search/routes'),
        expect.objectContaining({
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
        })
      );
    });

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /^Search$/i })
      ).toBeEnabled();
    });

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('rejects selecting the same starting point and destination', async () => {
    const user = userEvent.setup();

    render(<TripSearch />);

    mockLocation('1', 'Union Station');

    await user.type(screen.getByLabelText('From'), 'Union');

    const fromSuggestion = await screen.findByText('Union Station');
    await user.click(fromSuggestion);

    mockLocation('1', 'Union Station');

    await user.type(screen.getByLabelText('To'), 'Union');

    const toSuggestion = await screen.findByText('Union Station');
    await user.click(toSuggestion);

    await user.click(
      screen.getByRole('button', { name: /^Search$/i })
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      "Start and destination can't be the same"
    );

    expect(
      screen.getByRole('button', { name: /^Search$/i })
    ).toBeEnabled();
  });

  it('highlights the destination when it is missing', async () => {
    const user = userEvent.setup();

    render(<TripSearch />);

    mockLocation('start1', 'Union Station');

    await user.type(screen.getByLabelText('From'), 'Union');

    const fromSuggestion = await screen.findByText('Union Station');
    await user.click(fromSuggestion);

    await user.click(
      screen.getByRole('button', { name: /^Search$/i })
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a destination'
    );

    expect(screen.getByLabelText('To')).toHaveAttribute(
      'aria-invalid',
      'true'
    );

    expect(screen.getByLabelText('From')).toHaveAttribute(
      'aria-invalid',
      'false'
    );
  });

  it('highlights the starting point when it is missing', async () => {
    const user = userEvent.setup();

    render(<TripSearch />);

    await user.click(
      screen.getByRole('button', { name: /^Search$/i })
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a starting point'
    );

    expect(screen.getByLabelText('From')).toHaveAttribute(
      'aria-invalid',
      'true'
    );

    expect(screen.getByLabelText('To')).toHaveAttribute(
      'aria-invalid',
      'false'
    );
  });

  it('shows no routes found when the backend returns NO_ROUTES_FOUND', async () => {
    const user = userEvent.setup();

    render(<TripSearch />);

    await selectTwoLocations(user);

    // Mock the backend's 404 response.
    fetchMock.mockResolvedValueOnce(
      Response.json(
        {
          code: 'NO_ROUTES_FOUND',
          message: 'No routes found for this time.',
        },
        { status: 404 }
      )
    );

    await user.click(
      screen.getByRole('button', { name: /^Search$/i })
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'No routes found for this time'
      );
    });

    expect(
      screen.getByRole('button', { name: /^Search$/i })
    ).toBeEnabled();
  });

  it('shows no routes found when the API returns an empty routes array', async () => {
    const user = userEvent.setup();

    render(<TripSearch />);

    await selectTwoLocations(user);

    // Mock a successful response with no available routes.
    fetchMock.mockResolvedValueOnce(
      Response.json({
        routes: [],
      })
    );

    await user.click(
      screen.getByRole('button', { name: /^Search$/i })
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'No routes found for this time'
      );
    });

    expect(
      screen.getByRole('button', { name: /^Search$/i })
    ).toBeEnabled();
  });
});
