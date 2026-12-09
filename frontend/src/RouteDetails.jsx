import { useState } from 'react';
import formatTravelTime from './formatTravelTime.js';
import { getSaveRouteMessage } from './saveRouteMessages.js';
import './FareBreakdown.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
const AUTH_TOKEN_KEY = 'fairfare_auth_token';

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
    known.find(
      (name) => name.toLowerCase() === key.toLowerCase()
    ) || 'Unknown'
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

  if (!route) return null;

  const hasMiddleRide = Boolean(
    route.route_mid ||
    route.agency_mid ||
    route.depart_mid ||
    route.arrive_mid
  );

  const hasTransfer = Boolean(
    route.route_2 ||
    route.agency_2 ||
    route.transfer_stop_1 ||
    route.transfer_stop_2 ||
    route.transfer_stop ||
    route.depart_2 ||
    route.arrive_2
  );

  const firstTransferStop =
    route.transfer_stop_1 || route.transfer_stop;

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
        throw new Error(response.status === 409 || response.status === 401 ? message : data.error || message);
      }

      setSaveMessage(message);
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setSaving(false);
    }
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
        <button
          type="button"
          onClick={handleSaveRoute}
          disabled={saving}
        >
          {saving ? 'Saving...' : 'Save route'}
        </button>
      </div>

      {saveMessage && (
        <p className="status-message" role="status">
          {saveMessage}
        </p>
      )}

      {saveError && (
        <p role="alert">
          {saveError}
        </p>
      )}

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
        <button
          type="button"
          className="fare-breakdown-back"
          onClick={onBack}
        >
          ← Back
        </button>
      )}
    </section>
  );
}
