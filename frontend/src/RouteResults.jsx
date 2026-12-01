
import './RouteResults.css';

const sampleRoutes = [
  {
    id: 1,
    route: 'TTC Line 1 + Bus 36',
    agency: 'TTC',
    departure: '9:00 AM',
    arrival: '9:45 AM',
    duration: '45 min',
    transfers: 1,
    fare: 3.30,
  },
  {
    id: 2,
    route: 'GO Transit Train',
    agency: 'GO Transit',
    departure: '9:10 AM',
    arrival: '9:40 AM',
    duration: '30 min',
    transfers: 0,
    fare: 5.50,
  },
];

export default function RouteResults({
  routes = sampleRoutes,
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
          {routes.map((route) => (
            <article className="route-card" key={route.id}>
              <h3>{route.route}</h3>
              <p>Agency: {route.agency}</p>
              <p>
                {route.departure} - {route.arrival}
              </p>
              <p>Duration: {route.duration}</p>
              <p>Transfers: {route.transfers}</p>
              <p>Fare: ${Number(route.fare).toFixed(2)}</p>

              <button
                type="button"
                onClick={() => onSelectRoute?.(route)}
              >
                Select Route
              </button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
