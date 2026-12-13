import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  cleanup,
} from '@testing-library/react';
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
          features: [
            {
              id: '1',
              place_name: 'Union Station',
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

    // 2. Mapbox Searchbox (POIs) - Return empty to avoid crash
    if (url.includes('search/searchbox/v1/forward')) {
      return Response.json({ features: [] });
    }

    // 3. Backend stop search
    if (url.includes('stops/search')) {
      return Response.json([]);
    }

    // 4. Rider categories lookup
    if (url.includes('/api/rider-categories')) {
      return Response.json([
        { category_id: 1, category_name: 'Adult' },
        { category_id: 2, category_name: 'Youth' },
        { category_id: 3, category_name: 'Student' },
        { category_id: 4, category_name: 'Post-Secondary Student' },
        { category_id: 5, category_name: 'Senior' },
        { category_id: 6, category_name: 'Low-Income' },
      ]);
    }

    // 5. Route search API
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

function setTorontoMorning() {
  // Keep debounce timers real while fixing Toronto at 10:15:45 in standard time.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-08T15:15:45Z'));
}

describe('TripSearch departure time (#217)', () => {
  beforeEach(setTorontoMorning);
  afterEach(() => vi.useRealTimers());

  const departureInput = () => screen.getByLabelText('Departure Time');
  const searchButton = () =>
    screen.getByRole('button', { name: 'Search', exact: true });
  const searchBodies = () =>
    fetchMock.mock.calls
      .filter(([url]) => url.includes('/api/search/routes'))
      .map(([, options]) => JSON.parse(options.body));

  function chooseTime(value) {
    fireEvent.change(departureInput(), { target: { value } });
  }

  async function selectTripLocations(user) {
    await user.type(screen.getByLabelText('From'), 'Union');
    await user.click(await screen.findByText('Union Station'));
    await user.type(screen.getByLabelText('To'), 'End');
    await user.click(await screen.findByText('End Point'));
  }

  it('starts empty with an accessible Now hint and lets the backend choose the time and date', async () => {
    const user = userEvent.setup();
    render(<TripSearch />);

    expect(departureInput()).toHaveValue('');
    expect(departureInput()).toHaveAccessibleDescription('Now');
    expect(screen.getByText('Now', { exact: true })).toBeVisible();

    await selectTripLocations(user);
    await user.click(searchButton());

    expect(searchBodies()).toHaveLength(1);
    expect(searchBodies()[0]).not.toHaveProperty('departure_time');
    expect(searchBodies()[0]).not.toHaveProperty('travel_date');
  });

  it('sends a chosen future time and returns to Now when it is cleared', async () => {
    const user = userEvent.setup();
    render(<TripSearch />);
    await selectTripLocations(user);

    chooseTime('11:30');
    await user.click(searchButton());
    expect(searchBodies()).toHaveLength(1);
    expect(searchBodies()[0]).toHaveProperty('departure_time', '11:30:00');

    chooseTime('');
    expect(departureInput()).toHaveAccessibleDescription('Now');
    await user.click(searchButton());
    expect(searchBodies()).toHaveLength(2);
    expect(searchBodies()[1]).not.toHaveProperty('departure_time');
  });

  it('blocks a past time and clears its message when corrected', async () => {
    const user = userEvent.setup();
    render(<TripSearch />);
    await selectTripLocations(user);

    chooseTime('10:14');
    await user.click(searchButton());

    expect(
      screen.getByText('Choose a time from now on', { exact: true }),
    ).toBeInTheDocument();
    expect(departureInput()).toHaveAttribute('aria-invalid', 'true');
    expect(searchBodies()).toEqual([]);

    chooseTime('10:10');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Choose a time from now on',
    );

    chooseTime('10:16');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(departureInput()).toHaveAttribute('aria-invalid', 'false');
    await user.click(searchButton());
    expect(searchBodies()).toHaveLength(1);
    expect(searchBodies()[0]).toHaveProperty('departure_time', '10:16:00');
  });

  it('clears the past-time message when the picker is cleared', async () => {
    const user = userEvent.setup();
    render(<TripSearch />);
    await selectTripLocations(user);

    chooseTime('10:14');
    await user.click(searchButton());
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Choose a time from now on',
    );

    chooseTime('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(departureInput()).toHaveAccessibleDescription('Now');
    await user.click(searchButton());
    expect(searchBodies()).toHaveLength(1);
    expect(searchBodies()[0]).not.toHaveProperty('departure_time');
  });

  it('accepts the current selectable minute even after that minute has started', async () => {
    const user = userEvent.setup();
    render(<TripSearch />);
    await selectTripLocations(user);

    chooseTime('10:15');
    await user.click(searchButton());

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(searchBodies()).toHaveLength(1);
    expect(searchBodies()[0]).toHaveProperty('departure_time', '10:15:00');
  });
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
      expect(screen.getByRole('alert')).toHaveTextContent(
        /Enter a starting point/i,
      );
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
        /Start and destination can't be the same/i,
      );
    });
  });

  it('shows a no routes found error if the API returns 404', async () => {
    // Override the route search mock specifically for this test to return a 404
    fetchMock.mockImplementation(async (url) => {
      if (url.includes('geocoding/v5/mapbox.places')) {
        if (url.includes('Start'))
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
        if (url.includes('End'))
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
      if (url.includes('search/searchbox/v1/forward'))
        return Response.json({ features: [] });
      if (url.includes('stops/search')) return Response.json([]);
      if (url.includes('/api/rider-categories')) {
        return Response.json([
          { category_id: 1, category_name: 'Adult' },
          { category_id: 2, category_name: 'Youth' },
          { category_id: 3, category_name: 'Student' },
          { category_id: 4, category_name: 'Post-Secondary Student' },
          { category_id: 5, category_name: 'Senior' },
          { category_id: 6, category_name: 'Low-Income' },
        ]);
      }
      if (url.includes('/api/search/routes')) {
        return new Response(
          JSON.stringify({ message: 'No routes found for this time.' }),
          { status: 404 },
        );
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
      expect(screen.getByRole('alert')).toHaveTextContent(
        /No routes found for this time/i,
      );
    });
    expect(screen.getByRole('button', { name: /^Search$/i })).toBeEnabled();
  });

  it('highlights the empty From field and clears the highlight once a place is chosen', async () => {
    const user = userEvent.setup();
    render(<TripSearch />);

    await user.click(screen.getByRole('button', { name: /Search/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Enter a starting point/i,
    );
    expect(screen.getByLabelText('From')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(screen.getByLabelText('To')).toHaveAttribute(
      'aria-invalid',
      'false',
    );
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining('/api/search/routes'),
      expect.anything(),
    );

    await user.type(screen.getByLabelText('From'), 'Union');
    await user.click(await screen.findByText(/Union Station/i));

    expect(screen.getByLabelText('From')).toHaveAttribute(
      'aria-invalid',
      'false',
    );
  });

  it('highlights the empty To field when only a starting point is chosen', async () => {
    const user = userEvent.setup();
    render(<TripSearch />);

    await user.type(screen.getByLabelText('From'), 'Union');
    await user.click(await screen.findByText(/Union Station/i));
    await user.click(screen.getByRole('button', { name: /Search/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Enter a destination/i,
    );
    expect(screen.getByLabelText('To')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('From')).toHaveAttribute(
      'aria-invalid',
      'false',
    );
  });

  it('removes routes from an earlier search when a new search finds none', async () => {
    let routeCalls = 0;
    const defaultMock = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (url, options) => {
      if (url.includes('geocoding/v5/mapbox.places')) {
        if (url.includes('Start'))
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
        if (url.includes('End'))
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
      if (url.includes('/api/search/routes')) {
        routeCalls += 1;
        if (routeCalls === 1) {
          return Response.json({
            routes: [
              {
                route_1: '109',
                start_stop_name: 'Start Stop',
                end_stop_name: 'End Stop',
                depart_1: '08:05:00',
                arrive_1: '08:30:00',
              },
            ],
          });
        }
        return new Response(
          JSON.stringify({ message: 'No routes found for this time.' }),
          { status: 404 },
        );
      }
      return defaultMock(url, options);
    });

    const user = userEvent.setup();
    render(<TripSearch />);

    await user.type(screen.getByLabelText('From'), 'Start');
    await user.click(await screen.findByText(/Start Point/i));
    await user.type(screen.getByLabelText('To'), 'End');
    await user.click(await screen.findByText(/End Point/i));

    await user.click(screen.getByRole('button', { name: /Search/i }));
    expect(await screen.findByText('Available Routes')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Search$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /No routes found for this time/i,
    );
    expect(screen.queryByText('Available Routes')).not.toBeInTheDocument();
  });

  it('uses the API category IDs and displays updated fares when searching with a different category', async () => {
    const defaultMock = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (url, options) => {
      if (url.includes('/api/rider-categories')) {
        return Response.json([
          { category_id: 101, category_name: 'Adult' },
          { category_id: 102, category_name: 'Youth' },
          { category_id: 103, category_name: 'Student' },
          { category_id: 104, category_name: 'Post-Secondary Student' },
          { category_id: 115, category_name: 'Senior' },
          { category_id: 106, category_name: 'Low-Income' },
        ]);
      }
      if (url.includes('/api/search/routes')) {
        return Response.json({
          routes: [
            {
              route_1: '1',
              start_stop_name: 'Union Station',
              end_stop_name: 'End Point',
              depart_1: '08:05:00',
              arrive_1: '08:30:00',
              total_fare:
                JSON.parse(options.body).category_id === 115 ? 2.25 : 3.3,
            },
          ],
        });
      }
      return defaultMock(url, options);
    });

    const user = userEvent.setup();
    render(<TripSearch />);

    await screen.findByRole('option', { name: 'Senior' });
    const categorySelect = screen.getByLabelText(/Rider category/i);
    expect(categorySelect).toHaveValue('101');
    expect(Array.from(categorySelect.options).map((opt) => opt.text)).toEqual([
      'Adult',
      'Youth',
      'Student',
      'Post-Secondary Student',
      'Senior',
      'Low-Income',
    ]);

    await user.type(screen.getByLabelText('From'), 'Union');
    await user.click(await screen.findByText(/Union Station/i));
    await user.type(screen.getByLabelText('To'), 'End');
    await user.click(await screen.findByText(/End Point/i));

    const searchButton = screen.getByRole('button', {
      name: 'Search',
      exact: true,
    });
    await user.click(searchButton);
    expect(await screen.findByLabelText('Total fare')).toHaveTextContent(
      '$3.30',
    );

    await user.selectOptions(categorySelect, '115');
    await user.click(searchButton);
    expect(await screen.findByLabelText('Total fare')).toHaveTextContent(
      '$2.25',
    );
    expect(
      fetchMock.mock.calls
        .filter(([url]) => url.includes('/api/search/routes'))
        .map(([, options]) => JSON.parse(options.body).category_id),
    ).toEqual([101, 115]);
  });

  it('omits category_id when categories cannot be loaded and lets the server apply the Adult fare', async () => {
    const defaultMock = fetchMock.getMockImplementation();
    fetchMock.mockImplementation((url, options) =>
      url.includes('/api/rider-categories')
        ? Promise.resolve(Response.json({}, { status: 503 }))
        : defaultMock(url, options),
    );
    const user = userEvent.setup();
    render(<TripSearch />);

    await user.type(screen.getByLabelText('From'), 'Union');
    await user.click(await screen.findByText('Union Station'));
    await user.type(screen.getByLabelText('To'), 'End');
    await user.click(await screen.findByText('End Point'));
    expect(screen.getByLabelText('Rider category')).toHaveDisplayValue('Adult');
    expect(screen.getAllByRole('option')).toHaveLength(1);

    await user.click(
      screen.getByRole('button', { name: 'Search', exact: true }),
    );
    const searchCall = fetchMock.mock.calls.find(([url]) =>
      url.includes('/api/search/routes'),
    );
    expect(JSON.parse(searchCall[1].body)).not.toHaveProperty('category_id');
  });

  it('uses a guest search in memory and starts clean when Trip Search is reopened', async () => {
    const defaultMock = fetchMock.getMockImplementation();
    fetchMock.mockImplementation((url, options) => {
      if (url.includes('/api/search/routes')) {
        return Promise.resolve(
          Response.json({
            routes: [
              {
                agency_1: 'ttc',
                route_1: '1',
                start_stop_name: 'Union Station',
                end_stop_name: 'End Point',
                depart_1: '10:15:00',
                arrive_1: '10:45:00',
                total_fare: 2.25,
              },
            ],
          }),
        );
      }
      return defaultMock(url, options);
    });

    const unrelatedKey = 'unrelated-setting-issue52';
    localStorage.setItem(unrelatedKey, 'local');
    sessionStorage.setItem(unrelatedKey, 'session');
    const storageWrites = ['setItem', 'removeItem', 'clear'].map((method) =>
      vi.spyOn(Storage.prototype, method),
    );
    const cookieWrite = vi.spyOn(document, 'cookie', 'set');

    try {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-09T08:00:00-05:00'));
      const user = userEvent.setup();
      const { unmount } = render(<TripSearch isGuest />);
      await user.type(screen.getByLabelText('From'), 'Union');
      await user.click(await screen.findByText('Union Station'));
      await user.type(screen.getByLabelText('To'), 'End');
      await user.click(await screen.findByText('End Point'));
      await user.selectOptions(
        screen.getByLabelText('Rider category'),
        screen.getByRole('option', { name: 'Senior' }),
      );
      fireEvent.change(screen.getByLabelText('Departure Time'), {
        target: { value: '10:15' },
      });
      await user.click(
        screen.getByRole('button', { name: 'Search', exact: true }),
      );

      expect(
        await screen.findByRole('heading', { name: 'Available Routes' }),
      ).toBeInTheDocument();
      const searchCalls = () =>
        fetchMock.mock.calls.filter(([url]) =>
          url.includes('/api/search/routes'),
        );
      expect(searchCalls()).toHaveLength(1);
      expect(JSON.parse(searchCalls()[0][1].body)).toMatchObject({
        start_lat: 43.65,
        start_lon: -79.38,
        end_lat: 43.7,
        end_lon: -79.5,
        category_id: 5,
        departure_time: '10:15:00',
      });
      await user.click(
        screen.getByRole('button', { name: 'See fare breakdown' }),
      );
      expect(
        screen.getByRole('heading', { name: 'Fare breakdown - 1' }),
      ).toBeInTheDocument();

      unmount();
      render(<TripSearch isGuest />);
      expect(screen.getByLabelText('From')).toHaveValue('');
      expect(screen.getByLabelText('To')).toHaveValue('');
      expect(screen.getByRole('option', { name: 'Adult' }).selected).toBe(true);
      expect(screen.getByLabelText('Departure Time')).toHaveValue('');
      expect(
        screen.queryByRole('heading', { name: 'Available Routes' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: /Fare breakdown/ }),
      ).not.toBeInTheDocument();
      await user.click(
        screen.getByRole('button', { name: 'Search', exact: true }),
      );
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Enter a starting point',
      );
      expect(searchCalls()).toHaveLength(1);

      for (const write of [...storageWrites, cookieWrite])
        expect(write).not.toHaveBeenCalled();
      expect(localStorage.getItem(unrelatedKey)).toBe('local');
      expect(sessionStorage.getItem(unrelatedKey)).toBe('session');
    } finally {
      vi.useRealTimers();
      for (const write of [...storageWrites, cookieWrite]) write.mockRestore();
      localStorage.removeItem(unrelatedKey);
      sessionStorage.removeItem(unrelatedKey);
    }
  });
});

describe('TripSearch Use my location button (#221 and #222)', () => {
  function stubPositionRequest() {
    let resolvePosition;
    const getCurrentPosition = vi.fn((success) => {
      resolvePosition = success;
    });
    vi.stubGlobal('navigator', {
      ...window.navigator,
      geolocation: { getCurrentPosition },
    });
    return {
      getCurrentPosition,
      deliver: (position) => resolvePosition(position),
    };
  }

  function holdReverseGeocoding() {
    let sendResponse;
    const response = new Promise((resolve) => {
      sendResponse = resolve;
    });
    const reverseGeocode = vi.fn(() => response);
    const defaultFetch = fetchMock.getMockImplementation();
    vi.stubEnv('VITE_MAPBOX_TOKEN', 'mock-token');
    fetchMock.mockImplementation((url, options) => {
      if (url.includes('/mapbox.places/-79.382,43.651.json')) {
        return reverseGeocode(url, options);
      }
      return defaultFetch(url, options);
    });
    return { reverseGeocode, sendResponse };
  }

  const browserPosition = { coords: { latitude: 43.651, longitude: -79.382 } };
  const reverseAddress = () =>
    Response.json({
      features: [
        { place_name: 'Resolved Toronto address', center: [-79.39, 43.66] },
      ],
    });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('fills From and keeps the location button disabled until reverse geocoding completes', async () => {
    const browser = stubPositionRequest();
    const { reverseGeocode, sendResponse } = holdReverseGeocoding();
    const user = userEvent.setup();
    render(<TripSearch />);

    await user.type(screen.getByLabelText('To'), 'End');
    await user.click(await screen.findByText('End Point'));
    const button = screen.getByRole('button', { name: 'Use my location' });
    expect(button).toBeEnabled();
    await user.click(button);

    expect(browser.getCurrentPosition).toHaveBeenCalledTimes(1);
    const waitingButton = screen.getByRole('button', {
      name: 'Finding your location...',
    });
    expect(waitingButton).toBeDisabled();

    let completion;
    await act(async () => {
      completion = browser.deliver(browserPosition);
    });
    expect(reverseGeocode).toHaveBeenCalledTimes(1);
    expect(waitingButton).toHaveTextContent('Finding your location...');
    expect(waitingButton).toBeDisabled();
    expect(screen.getByLabelText('From')).toHaveValue('');

    await act(async () => {
      sendResponse(reverseAddress());
      await completion;
    });

    expect(screen.getByLabelText('From')).toHaveValue(
      'Resolved Toronto address',
    );
    expect(screen.getByLabelText('To')).toHaveValue('End Point');
    expect(
      screen.getByRole('button', { name: 'Use my location' }),
    ).toBeEnabled();
    await user.click(
      screen.getByRole('button', { name: 'Search', exact: true }),
    );
    const [, request] = fetchMock.mock.calls.find(([url]) =>
      url.includes('/api/search/routes'),
    );
    expect(JSON.parse(request.body)).toMatchObject({
      start_lat: 43.651,
      start_lon: -79.382,
      end_lat: 43.7,
      end_lon: -79.5,
    });
  });

  it('does not replace a manual selection when a cancelled reverse lookup returns', async () => {
    const browser = stubPositionRequest();
    const { reverseGeocode, sendResponse } = holdReverseGeocoding();
    const user = userEvent.setup();
    render(<TripSearch />);
    await user.click(screen.getByRole('button', { name: 'Use my location' }));

    let completion;
    await act(async () => {
      completion = browser.deliver(browserPosition);
    });
    const [, { signal }] = reverseGeocode.mock.calls[0];

    await user.type(screen.getByLabelText('From'), 'Union');
    await user.click(await screen.findByText('Union Station'));
    expect(signal.aborted).toBe(true);

    await act(async () => {
      sendResponse(reverseAddress());
      await completion;
    });

    expect(screen.getByLabelText('From')).toHaveValue('Union Station');
    expect(
      screen.getByRole('button', { name: 'Use my location' }),
    ).toBeEnabled();
  });
});
