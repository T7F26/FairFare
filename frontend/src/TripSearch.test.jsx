import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import TripSearch from './TripSearch';

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();

  fetchMock.mockImplementation(async (url) => {
    // 1. Mapbox Geocoding (Addresses)
    if (url.includes('geocoding/v5/mapbox.places')) {
      if (url.includes('Union') || url.includes('Start')) {
        return Response.json({
          features: [{ id: '1', place_name: 'Union Station', center: [-79.38, 43.65], relevance: 1 }],
        });
      }
      if (url.includes('End')) {
        return Response.json({
          features: [{ id: '2', place_name: 'End Point', center: [-79.5, 43.7], relevance: 1 }],
        });
      }
      return Response.json({ features: [] });
    }

    // 2. Mapbox Searchbox (POIs) - Return empty to avoid crash
    if (url.includes('search/searchbox/v1/forward')) {
      return Response.json({ features: [] });
    }

    // 3. Backend stop search
    if (url.includes('stops/search')) {
      return Response.json([]);
    }

    // 4. Route search API
    if (url.includes('/api/search/routes')) {
      return Response.json({ routes: [] });
    }

    return Response.json({});
  });

  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
});

describe('TripSearch', () => {
  it('sets Union Station as the destination and requires a starting point', async () => {
    const user = userEvent.setup();
    render(<TripSearch />);

    // Type in the "To" field
    await user.type(screen.getByLabelText('To'), 'Union');
    const suggestion = await screen.findByText(/Union Station/i);
    await user.click(suggestion);

    expect(screen.getByLabelText('To')).toHaveValue('Union Station');

    // Click Search without a starting point
    await user.click(screen.getByRole('button', { name: /Search/i }));
    
    // Verify the missing start error
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Enter a starting point/i);
    });
  });

  it('rejects selecting the same place as the starting point', async () => {
    const user = userEvent.setup();
    render(<TripSearch />);

    // Select "From"
    await user.type(screen.getByLabelText('From'), 'Union');
    const fromSuggestion = await screen.findByText(/Union Station/i);
    await user.click(fromSuggestion);

    // Select "To" (same place)
    await user.type(screen.getByLabelText('To'), 'Union');
    const toSuggestion = await screen.findByText(/Union Station/i);
    await user.click(toSuggestion);

    await user.click(screen.getByRole('button', { name: /Search/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        /Start and destination can't be the same/i
      );
    });
  });

  it('shows a no routes found error if the API returns 404', async () => {
    // Override the route search mock specifically for this test to return a 404
    fetchMock.mockImplementation(async (url) => {
      if (url.includes('geocoding/v5/mapbox.places')) {
        if (url.includes('Start')) return Response.json({ features: [{ id: '1', place_name: 'Start Point', center: [-79.38, 43.65], relevance: 1 }] });
        if (url.includes('End')) return Response.json({ features: [{ id: '2', place_name: 'End Point', center: [-79.5, 43.7], relevance: 1 }] });
      }
      if (url.includes('search/searchbox/v1/forward')) return Response.json({ features: [] });
      if (url.includes('stops/search')) return Response.json([]);
      if (url.includes('/api/search/routes')) {
        return new Response(JSON.stringify({ message: "No routes found for this time." }), { status: 404 });
      }
      return Response.json({});
    });

    const user = userEvent.setup();
    render(<TripSearch />);

    await user.type(screen.getByLabelText('From'), 'Start');
    await user.click(await screen.findByText(/Start Point/i));
    
    await user.type(screen.getByLabelText('To'), 'End');
    await user.click(await screen.findByText(/End Point/i));

    await user.click(screen.getByRole('button', { name: /Search/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/No routes found for this time/i);
    });
    expect(screen.getByRole('button', { name: /^Search$/i })).toBeEnabled();
  });
});