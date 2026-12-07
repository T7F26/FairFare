import formatTravelTime from './formatTravelTime.js';
import './FareBreakdown.css';

function formatFare(totalFare) {
  if (totalFare === null || totalFare === undefined || totalFare === '') {
    return 'Fare not available';
  }
  const num = Number(totalFare);
  if (Number.isNaN(num)) {
    return 'Fare not available';
  }
  return `$${num.toFixed(2)}`;
}

export default function RouteDetails({ route, onBack }) {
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

  const firstTransferStop = route.transfer_stop_1 || route.transfer_stop;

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
        <strong>Travel time:</strong> {formatTravelTime(route.travel_time_minutes)}
      </p>

      <p>
        <strong>Total fare:</strong> {formatFare(route.total_fare)}
      </p>

      <div className="ride-leg">
        <h3>Ride 1</h3>
        <p>
          <strong>Agency:</strong> {route.agency_1 || 'Unknown'}
        </p>
        <p>
          <strong>Route:</strong> {route.route_1 || 'N/A'}
        </p>
        <p>
          <strong>Departure:</strong> {route.depart_1 || 'N/A'}
        </p>
        <p>
          <strong>Arrival:</strong> {route.arrive_1 || 'N/A'}
        </p>
      </div>

      {hasTransfer && firstTransferStop && (
        <p className="transfer-stop">
          <strong>Transfer at:</strong> {firstTransferStop}
        </p>
      )}

      {hasMiddleRide && (
        <div className="ride-leg middle-ride-details">
          <h3>Middle Ride</h3>
          <p>
            <strong>Agency:</strong> {route.agency_mid || 'Unknown'}
          </p>
          <p>
            <strong>Route:</strong> {route.route_mid || 'N/A'}
          </p>
          <p>
            <strong>Departure:</strong> {route.depart_mid || 'N/A'}
          </p>
          <p>
            <strong>Arrival:</strong> {route.arrive_mid || 'N/A'}
          </p>
        </div>
      )}

      {hasMiddleRide && route.transfer_stop_2 && (
        <p className="transfer-stop">
          <strong>Transfer at:</strong> {route.transfer_stop_2}
        </p>
      )}

      {hasTransfer && (
        <div className="ride-leg transfer-details">
          <h3>{hasMiddleRide ? 'Final Ride' : 'Second Ride'}</h3>
          <p>
            <strong>Agency:</strong> {route.agency_2 || 'Unknown'}
          </p>
          <p>
            <strong>Route:</strong> {route.route_2 || 'N/A'}
          </p>
          <p>
            <strong>Departure:</strong> {route.depart_2 || 'N/A'}
          </p>
          <p>
            <strong>Arrival:</strong> {route.arrive_2 || 'N/A'}
          </p>
        </div>
      )}

      {onBack && (
        <button type="button" className="fare-breakdown-back" onClick={onBack}>
          ← Back
        </button>
      )}
    </section>
  );
}