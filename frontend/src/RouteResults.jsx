
import './RouteResults.css';

export default function RouteResults({
  routes = [],
  onSelectRoute,
}) {
  return (
    <section className="route-results">
      <h2>Available Routes</h2>
      <p>Choose the best route for your trip.</p>

      {routes.length === 0 ? (
        <p>No routes found for this time.</p>
      ) : (
        <div className="route-list">
          {routes.map((route, index) => {
            const hasTransfer = Boolean(
              route.route_2 || route.agency_2
            );

            return (
              <article
                className="route-card"
                key={route.id ?? index}
              >
                <h3>
                  {route.route_1 || 'Transit Route'}
                </h3>

                <p>
                  <strong>From:</strong>{' '}
                  {route.start_stop_name || 'Unknown'}
                </p>

                <p>
                  <strong>To:</strong>{' '}
                  {route.end_stop_name || 'Unknown'}
                </p>

                <p>
                  <strong>Agency:</strong>{' '}
                  {route.agency_1 || 'Unknown'}
                </p>

                <p>
                  <strong>Departure:</strong>{' '}
                  {route.depart_1 || 'N/A'}
                </p>

                <p>
                  <strong>Arrival:</strong>{' '}
                  {route.arrive_1 || 'N/A'}
                </p>

                {hasTransfer && (
                  <div className="transfer-details">
                    <p>
                      <strong>Transfer at:</strong>{' '}
                      {route.transfer_stop || 'N/A'}
                    </p>

                    <p>
                      <strong>Second agency:</strong>{' '}
                      {route.agency_2 || 'Unknown'}
                    </p>

                    <p>
                      <strong>Second route:</strong>{' '}
                      {route.route_2 || 'N/A'}
                    </p>

                    <p>
                      <strong>Departure:</strong>{' '}
                      {route.depart_2 || 'N/A'}
                    </p>

                    <p>
                      <strong>Arrival:</strong>{' '}
                      {route.arrive_2 || 'N/A'}
                    </p>
                  </div>
                )}

                {onSelectRoute && (
                  <button
                    type="button"
                    onClick={() => onSelectRoute(route)}
                  >
                    Select Route
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
