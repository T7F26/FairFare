import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import formatTravelTime from './formatTravelTime.js';
import { getSaveRouteMessage } from './saveRouteMessages.js';
import './FareBreakdown.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
const AUTH_TOKEN_KEY = 'fairfare_auth_token';
const RoutePathMap = lazy(() => import('./RoutePathMap.jsx'));
const NO_MAP_PATH = 'This route does not have a map path available.';

// Builds the route-path query (trip, stops and sequences) for each ride of a route.
function makePathQuery(route, rides) {
  const legs = [];

  for (const ride of rides) {
    const trip = route[`trip_${ride}`];
    const from = route[`board_stop_${ride}_id`];
    const to = route[`alight_stop_${ride}_id`];
    const fromSequence = route[`board_stop_${ride}_sequence`];
    const toSequence = route[`alight_stop_${ride}_sequence`];
    const ids = [trip, from, to];

    if (
      ids.some((id) => typeof id !== 'string' || !id.trim()) ||
      !Number.isInteger(fromSequence) ||
      !Number.isInteger(toSequence) ||
      fromSequence < 0 ||
      fromSequence >= toSequence
    ) {
      return null;
    }

    // Encode IDs before joining so punctuation in a GTFS identifier cannot split a leg.
    legs.push(
      [...ids.map(encodeURIComponent), fromSequence, toSequence].join(':'),
    );
  }

  return new URLSearchParams({ legs: legs.join(',') });
}

// Turns the route-path response into map points, or null when a leg is missing.
function readMapPath(legs, expectedLegCount) {
  if (!Array.isArray(legs) || legs.length !== expectedLegCount) return null;

  const path = [];
  for (const leg of legs) {
    if (!Array.isArray(leg?.stops) || leg.stops.length < 2) return null;

    const points = [];
    for (const stop of leg.stops) {
      const values = [stop?.stop_lat, stop?.stop_lon];
      if (
        values.some(
          (value) =>
            typeof value !== 'number' &&
            (typeof value !== 'string' || !value.trim()),
        )
      )
        return null;

      const [lat, lon] = values.map(Number);
      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lon) ||
        Math.abs(lat) > 90 ||
        Math.abs(lon) > 180
      )
        return null;
      points.push([lat, lon]);
    }

    path.push({ ...leg, points });
  }
  return path;
}

// Display the total fare.
function formatFare(totalFare) {
  if (totalFare === null || totalFare === undefined || totalFare === '') {
    return 'Fare not available';
  }

  const num = Number(totalFare);

  if (!Number.isFinite(num)) {
    return 'Fare not available';
  }

  return `$${num.toFixed(2)}`;
}

// Convert database agency IDs into readable names.
function formatAgency(agency) {
  if (!agency) return 'Unknown';

  const names = {
    ttc: 'TTC',
    gotransit: 'GO Transit',
    go_transit: 'GO Transit',
    miway: 'MiWay',
    yrt: 'York Region Transit',
    brampton_transit: 'Brampton Transit',
    durham_region_transit: 'Durham Region Transit',
  };

  const key = String(agency).trim().toLowerCase();

  return names[key] || agency;
}

// Convert vehicle types into readable words.
function formatVehicle(vehicle) {
  if (vehicle === null || vehicle === undefined || vehicle === '') {
    return 'Unknown';
  }

  const types = {
    0: 'Streetcar',
    1: 'Subway train',
    2: 'Train',
    3: 'Bus',
  };

  const key = String(vehicle).trim();

  if (types[key]) {
    return types[key];
  }

  const known = ['Streetcar', 'Subway train', 'Train', 'Bus'];

  return (
    known.find((name) => name.toLowerCase() === key.toLowerCase()) || 'Unknown'
  );
}

// Reusable component for every ride.
function RideDetails({
  title,
  agency,
  vehicle,
  routeNumber,
  departure,
  arrival,
  boardAt,
  className = '',
}) {
  return (
    <div className={`ride-leg ${className}`.trim()}>
      <h3>{title}</h3>

      <p>
        <strong>Agency:</strong> {formatAgency(agency)}
      </p>

      <p>
        <strong>Vehicle:</strong> {formatVehicle(vehicle)}
      </p>

      <p>
        <strong>Route:</strong> {routeNumber || 'N/A'}
      </p>

      {boardAt !== undefined && (
        <p>
          <strong>Board at:</strong> {boardAt || 'Unknown'}
        </p>
      )}

      <p>
        <strong>Departure:</strong> {departure || 'N/A'}
      </p>

      <p>
        <strong>Arrival:</strong> {arrival || 'N/A'}
      </p>
    </div>
  );
}

// Main Route Details screen.
export default function RouteDetails({
  route,
  onBack,
  startPoint = null,
  endPoint = null,
  authToken = '',
}) {
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState('');
  const [mapState, setMapState] = useState(null);
  const mapRequest = useRef(null);

  // Abort when changing details screens or leaving this one.
  useEffect(() => () => mapRequest.current?.abort(), [route]);

  if (!route) return null;

  const currentMap = mapState?.route === route ? mapState : null;

  const hasMiddleRide = Boolean(
    route.route_mid || route.agency_mid || route.depart_mid || route.arrive_mid,
  );

  const hasTransfer = Boolean(
    route.route_2 ||
    route.agency_2 ||
    route.transfer_stop_1 ||
    route.transfer_stop_2 ||
    route.transfer_stop ||
    route.depart_2 ||
    route.arrive_2,
  );

  const firstTransferStop = route.transfer_stop_1 || route.transfer_stop;

  async function handleViewMap() {
    const rides = [1];
    if (route.trip_mid || hasMiddleRide) rides.push('mid');
    if (route.trip_2 || hasTransfer) rides.push(2);

    const query = makePathQuery(route, rides);
    if (!query) {
      setMapState({ route, error: NO_MAP_PATH });
      return;
    }

    mapRequest.current?.abort();
    const controller = new AbortController();
    mapRequest.current = controller;
    setMapState({ route, loading: true });

    try {
      const response = await fetch(`${API_URL}/api/route-path?${query}`, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (response.status === 404) {
        setMapState({ route, error: NO_MAP_PATH });
        return;
      }
      if (!response.ok) throw new Error('Route path request failed');

      const data = await response.json();
      if (controller.signal.aborted) return;
      const path = readMapPath(data?.legs, rides.length);
      setMapState(path ? { route, path } : { route, error: NO_MAP_PATH });
    } catch {
      if (!controller.signal.aborted) {
        setMapState({
          route,
          error: 'Could not load the route map. Please try again.',
        });
      }
    }
  }

  async function handleSaveRoute() {
    setSaveError('');
    setSaveMessage('');

    const token = authToken || localStorage.getItem(AUTH_TOKEN_KEY);
    if (!token) {
      setSaveError(getSaveRouteMessage(null, false));
      return;
    }

    const startLat = startPoint?.lat ?? route.start_lat;
    const startLon = startPoint?.lon ?? route.start_lon;
    const endLat = endPoint?.lat ?? route.end_lat;
    const endLon = endPoint?.lon ?? route.end_lon;
    const startName =
      startPoint?.name || startPoint?.stop_name || route.start_stop_name || '';
    const endName =
      endPoint?.name || endPoint?.stop_name || route.end_stop_name || '';

    if (
      startLat === undefined ||
      startLat === null ||
      startLon === undefined ||
      startLon === null ||
      endLat === undefined ||
      endLat === null ||
      endLon === undefined ||
      endLon === null
    ) {
      setSaveError('Route coordinates are missing.');
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(`${API_URL}/api/favorites`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          start_name: startName,
          start_lat: startLat,
          start_lon: startLon,
          end_name: endName,
          end_lat: endLat,
          end_lon: endLon,
        }),
      });

      const data = await response.json().catch(() => ({}));
      const message = getSaveRouteMessage(response.status);
      if (!response.ok) {
        throw new Error(
          response.status === 409 || response.status === 401
            ? message
            : data.error || message,
        );
      }

      setSaveMessage(message);
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (currentMap?.path) {
    return (
      <section className="route-details fare-breakdown" aria-label="Route map">
        <h2>Route Map</h2>
        <Suspense fallback={<p role="status">Loading map…</p>}>
          <RoutePathMap path={currentMap.path} />
        </Suspense>
        <button
          type="button"
          className="fare-breakdown-back"
          onClick={() => setMapState(null)}
        >
          ← Back to Route Details
        </button>
      </section>
    );
  }

  return (
    <section className="route-details fare-breakdown">
      <h2>Route Details</h2>

      <p>
        <strong>From:</strong> {route.start_stop_name || 'Unknown'}
      </p>

      <p>
        <strong>To:</strong> {route.end_stop_name || 'Unknown'}
      </p>

      <p>
        <strong>Travel time:</strong>{' '}
        {formatTravelTime(route.travel_time_minutes)}
      </p>

      <p>
        <strong>Total fare:</strong> {formatFare(route.total_fare)}
      </p>

      <div className="row-actions">
        <button type="button" onClick={handleSaveRoute} disabled={saving}>
          {saving ? 'Saving...' : 'Save route'}
        </button>
        <button
          type="button"
          onClick={handleViewMap}
          disabled={currentMap?.loading}
        >
          View on map
        </button>
      </div>

      {currentMap?.loading && <p role="status">Loading route map…</p>}
      {currentMap?.error && <p role="alert">{currentMap.error}</p>}

      {saveMessage && (
        <p className="status-message" role="status">
          {saveMessage}
        </p>
      )}

      {saveError && <p role="alert">{saveError}</p>}

      {/* First ride */}
      <RideDetails
        title="Ride 1"
        agency={route.agency_1}
        vehicle={route.type_1}
        routeNumber={route.route_1}
        boardAt={route.start_stop_name}
        departure={route.depart_1}
        arrival={route.arrive_1}
      />

      {/* First transfer stop */}
      {hasTransfer && firstTransferStop && (
        <p className="transfer-stop">
          <strong>Transfer at:</strong> {firstTransferStop}
        </p>
      )}

      {/* Middle ride when there are two transfers */}
      {hasMiddleRide && (
        <RideDetails
          title="Middle Ride"
          agency={route.agency_mid}
          vehicle={route.type_mid}
          routeNumber={route.route_mid}
          departure={route.depart_mid}
          arrival={route.arrive_mid}
          className="middle-ride-details"
        />
      )}

      {/* Second transfer stop */}
      {hasMiddleRide && route.transfer_stop_2 && (
        <p className="transfer-stop">
          <strong>Transfer at:</strong> {route.transfer_stop_2}
        </p>
      )}

      {/* Second or final ride */}
      {hasTransfer && (
        <RideDetails
          title={hasMiddleRide ? 'Final Ride' : 'Second Ride'}
          agency={route.agency_2}
          vehicle={route.type_2}
          routeNumber={route.route_2}
          departure={route.depart_2}
          arrival={route.arrive_2}
          className="transfer-details"
        />
      )}

      {/* Back button */}
      {onBack && (
        <button type="button" className="fare-breakdown-back" onClick={onBack}>
          ← Back
        </button>
      )}
    </section>
  );
}
