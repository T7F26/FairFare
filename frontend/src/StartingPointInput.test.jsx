
import {
  beforeEach,
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from '@testing-library/react';

import StartingPointInput from './StartingPointInput';

beforeEach(() => {
  vi.useRealTimers();
  vi.stubEnv('VITE_MAPBOX_TOKEN', 'test-token');
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// Mock Mapbox and backend search requests
function mockSearch(mapboxPlaces = [], stops = []) {
  const fetchMock = vi.fn((url) => {
    const isMapbox = String(url).includes('mapbox.com');

    return Promise.resolve({
      ok: true,
      status: 200,
      json: async () =>
        isMapbox
          ? { features: mapboxPlaces }
          : stops,
    });
  });

  vi.stubGlobal('fetch', fetchMock);

  return fetchMock;
}

describe('Starting Point error messages - Issue #58', () => {
  // TEST 1: Location does not exist
  it('shows Location not found when no results exist', async () => {
    const fetchMock = mockSearch([], []);

    render(<StartingPointInput />);

    const input = screen.getByRole('textbox');

    fireEvent.change(input, {
      target: { value: 'UnknownPlace12345' },
    });
    await waitFor(() => {
  expect(fetchMock).toHaveBeenCalledTimes(2);
}, { timeout: 3000 });
expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(
  expect.arrayContaining([
    expect.stringContaining('mapbox.com'),
    expect.stringContaining('/api/stops/search'),
  ])
);

    expect(
      await screen.findByText(
        'Location not found.',
        {},
        { timeout: 3000 }
      )
    ).toBeTruthy();
  });

  // TEST 2: Location is outside the GTA
  it('rejects a selected location outside the GTA', async () => {
    mockSearch(
      [
        {
          id: 'outside-1',
          place_name: 'Ottawa, Ontario',
          center: [-75.69, 45.42],
        },
      ],
      []
    );

    const onLocationSelect = vi.fn();

    render(
      <StartingPointInput
        onLocationSelect={onLocationSelect}
      />
    );

    const input = screen.getByRole('textbox');

    fireEvent.change(input, {
      target: { value: 'Ottawa' },
    });

    const suggestion = await screen.findByText(
      'Ottawa, Ontario',
      {},
      { timeout: 3000 }
    );

    fireEvent.click(suggestion);

    expect(
      await screen.findByText(
        'FairFare only covers the GTA.',
        {},
        { timeout: 3000 }
      )
    ).toBeTruthy();

    expect(onLocationSelect).not.toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Ottawa, Ontario',
      })
    );
  });

  // TEST 3: Valid location inside the GTA
  it('accepts a valid GTA location', async () => {
    mockSearch(
      [
        {
          id: 'toronto-1',
          place_name: 'Toronto, Ontario',
          center: [-79.38, 43.65],
        },
      ],
      []
    );

    const onLocationSelect = vi.fn();

    render(
      <StartingPointInput
        onLocationSelect={onLocationSelect}
      />
    );

    const input = screen.getByRole('textbox');

    fireEvent.change(input, {
      target: { value: 'Toronto' },
    });

    const suggestion = await screen.findByText(
      'Toronto, Ontario',
      {},
      { timeout: 3000 }
    );

    fireEvent.click(suggestion);

    await waitFor(() => {
      expect(onLocationSelect).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Toronto, Ontario',
        })
      );
    });

    expect(
      screen.queryByText(
        'FairFare only covers the GTA.'
      )
    ).toBeNull();
  });
});
