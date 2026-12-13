import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import '@testing-library/jest-dom/vitest';

import RouteMap from './RouteMap.jsx';
import {
  allPoints,
  cleanLegs,
  makeMarkerIcon,
  OSM_TILE_URL,
  toLatLon,
} from './mapHelpers.js';

// Tests for the map setup (See Route on Map story, task #292) and stops/transfers (#294).

const twoLegs = [
  [
    [43.7754, -79.258],
    [43.7097, -79.3015],
  ],
  [
    [43.7097, -79.3015],
    [43.6452, -79.3806],
  ],
];

describe('RouteMap (#292)', () => {
  it('shows an OpenStreetMap map with its attribution', () => {
    const { container } = render(<RouteMap legs={twoLegs} />);

    expect(screen.getByTestId('route-map')).toBeInTheDocument();
    expect(container.querySelector('.leaflet-container')).toBeInTheDocument();
    expect(screen.getByText(/OpenStreetMap/)).toBeInTheDocument();
    expect(
      container.querySelector('.leaflet-control-attribution'),
    ).toHaveTextContent('© OpenStreetMap contributors');
    expect(OSM_TILE_URL).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
  });

  it('draws one line per leg', () => {
    const { container } = render(<RouteMap legs={twoLegs} />);

    expect(container.querySelectorAll('path.route-map-leg')).toHaveLength(2);
    expect(container.querySelector('path.route-map-leg-1')).toBeInTheDocument();
    expect(container.querySelector('path.route-map-leg-2')).toBeInTheDocument();
  });

  it('marks the start and destination with L.divIcon markers', () => {
    const { container } = render(<RouteMap legs={twoLegs} />);

    expect(
      container.querySelector('.route-map-marker-start'),
    ).toBeInTheDocument();
    expect(
      container.querySelector('.route-map-marker-end'),
    ).toBeInTheDocument();
    // No default Leaflet marker images (they break with Vite).
    expect(
      container.querySelector('img.leaflet-marker-icon'),
    ).not.toBeInTheDocument();
  });

  it('still shows a map when there are no legs yet', () => {
    const { container } = render(<RouteMap />);

    expect(container.querySelector('.leaflet-container')).toBeInTheDocument();
    expect(container.querySelectorAll('path.route-map-leg')).toHaveLength(0);
    expect(
      container.querySelector('.route-map-marker'),
    ).not.toBeInTheDocument();
  });
});

describe('RouteMap stops and transfers (#294)', () => {
  const stops = [
    { name: 'Scarborough Centre', lat: 43.7754, lon: -79.258 },
    { name: 'Kennedy Station', lat: 43.7097, lon: -79.3015 },
    { name: 'Union Station', lat: 43.6452, lon: -79.3806 },
  ];

  const transfers = [{ name: 'Kennedy Station', lat: 43.7097, lon: -79.3015 }];

  it('shows start, "Transfer at ..." transfer, and destination markers with stop names', () => {
    const { container } = render(
      <RouteMap legs={twoLegs} stops={stops} transfers={transfers} />,
    );

    const startMarker = container.querySelector('.route-map-marker-start');
    const transferMarker = container.querySelector(
      '.route-map-marker-transfer',
    );
    const endMarker = container.querySelector('.route-map-marker-end');

    expect(startMarker).toBeInTheDocument();
    expect(startMarker).toHaveTextContent('Scarborough Centre');

    expect(transferMarker).toBeInTheDocument();
    expect(transferMarker).toHaveTextContent('Transfer at Kennedy Station');

    expect(endMarker).toBeInTheDocument();
    expect(endMarker).toHaveTextContent('Union Station');
  });

  it('assigns distinct leg classes across multiple legs', () => {
    const { container } = render(<RouteMap legs={twoLegs} />);

    expect(container.querySelector('.route-map-leg-1')).toBeInTheDocument();
    expect(container.querySelector('.route-map-leg-2')).toBeInTheDocument();
  });
});

describe('map helpers (#292)', () => {
  it('reads points given as [lat, lon], { lat, lon } or text', () => {
    expect(toLatLon([43.6, -79.3])).toEqual([43.6, -79.3]);
    expect(toLatLon({ lat: '43.6', lon: '-79.3' })).toEqual([43.6, -79.3]);
    expect(toLatLon({ lat: 43.6, lng: -79.3 })).toEqual([43.6, -79.3]);
    expect(toLatLon(['x', 1])).toBeNull();
  });

  it('drops bad points and empty legs, and collects all points to zoom to', () => {
    const legs = [
      [
        [43.6, -79.3],
        ['bad', 0],
      ],
      [],
      [[43.7, -79.4]],
    ];
    expect(cleanLegs(legs)).toEqual([[[43.6, -79.3]], [[43.7, -79.4]]]);
    expect(allPoints(legs)).toEqual([
      [43.6, -79.3],
      [43.7, -79.4],
    ]);
    expect(cleanLegs(null)).toEqual([]);
  });

  it('makes divIcon markers with a class for each kind', () => {
    const icon = makeMarkerIcon('transfer', 'Kennedy');
    expect(icon.options.className).toBe(
      'route-map-marker route-map-marker-transfer',
    );
    expect(icon.options.html).toContain('Kennedy');
  });
});
