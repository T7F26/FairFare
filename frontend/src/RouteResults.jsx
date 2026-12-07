import { useState } from 'react';
import './RouteResults.css';
import formatTravelTime from './formatTravelTime.js';
import getRouteAgencies from './routeAgencies.js';

// Shows a route's total fare like $3.30 (See Total Fare story, task #74).
// The total is worked out by the fare arithmetic tasks (#75 and #76) and sent as total_fare.
function formatFare(totalFare) {
  if (totalFare === null || totalFare === undefined || totalFare === '') {
    return 'Fare not available';
  }
  return `$${Number(totalFare).toFixed(2)}`;
}

export default function RouteResults({
  routes = [],
  onSelectRoute,
  onShowFareBreakdown,
  sortBy: controlledSortBy,
  onSortChange,
}) {
    const[internalSortBy, setInternalSortBy] = useState('lowest-fare');
    const sortBy = controlledSortBy ?? internalSortBy;
    const handleSortChange = (nextSort) => {
      if (onSortChange) {
        onSortChange(nextSort);
      } else {
        setInternalSortBy(nextSort);
      }
    };
    const getSafeFare = (r) => r.total_fare ?? Infinity;
    const getSafeTime = (r) => r.travel_time_minutes ?? Infinity;
  const sortedRoutes = [...routes].sort((a,b)=>{
    if(sortBy === 'lowest-fare'){
      const fareA = getSafeFare(a);
      const fareB = getSafeFare(b);
      if(fareA !== fareB){
        return fareA - fareB;
      }
      const timeA = getSafeTime(a);
      const timeB = getSafeTime(b);
      if(timeA===timeB) return 0;
      return timeA - timeB;

    }else{
      const timeA = getSafeTime(a);
      const timeB = getSafeTime(b);
      if(timeA !== timeB){
        return timeA - timeB;
      }
      // Same travel time: the cheaper route comes first (Sort by Shortest Time story, task #104).
      const fareA = getSafeFare(a);
      const fareB = getSafeFare(b);
      if(fareA===fareB) return 0;
      return fareA - fareB;
    }
  });
  return (
    <section className="route-results">
      <h2>Available Routes</h2>
      <p>Choose the best route for your trip.</p>

      {routes.length === 0 ? (
        <p>No routes found for this time.</p>
      ) : (
        <>
        <div className="sort-controls">
          <label htmlFor="sort-routes">Sort by:</label>
          <select id="sort-routes" value={sortBy} onChange={(e)=>handleSortChange(e.target.value)}>
            <option value="lowest-fare">Lowest fare</option>
            <option value="shortest-time">Shortest time</option>
          </select>
        </div>
        <div className="route-list">
          {sortedRoutes.map((route, index) => {
            const hasTransfer = Boolean(
              route.route_2 || route.agency_2
            );
            const hasMiddleRide = Boolean(
              route.route_mid ||
                route.agency_mid ||
                route.depart_mid ||
                route.arrive_mid
            );
            const agencies = getRouteAgencies(route);

            return (
              <article
                className="route-card"
                key={route.id ?? index}
              >
                <div className="route-card-header">
                  <div>
                    <div className="route-title-row">
                      <h3>
                        {route.route_1 || 'Transit Route'}
                        {route.route_2 ? ` then ${route.route_2}` : ''}
                      </h3>
                      {/* Cheapest Route Marked: the backend sets is_cheapest on every route with the lowest fare. */}
                      {route.is_cheapest === true && (
                        <span className="cheapest-label">Cheapest</span>
                      )}
                    </div>
                    {agencies.length > 0 && (
                      <ul className="agency-labels" aria-label="Agencies used">
                        {agencies.map((agency, position) => (
                          <li className="agency-label" key={`${agency}-${position}`}>
                            {agency}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="route-summary">
                    <p className="route-time" aria-label="Travel time">
                      {formatTravelTime(route.travel_time_minutes)}
                    </p>
                    <p className="route-fare" aria-label="Total fare">
                      {formatFare(route.total_fare)}
                    </p>
                  </div>
                </div>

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

                {hasMiddleRide && (
                  <div className="middle-ride-details">
                    <p>
                      <strong>Middle agency:</strong>{' '}
                      {route.agency_mid || 'Unknown'}
                    </p>

                    <p>
                      <strong>Middle route:</strong>{' '}
                      {route.route_mid || 'N/A'}
                    </p>

                    <p>
                      <strong>Middle departure:</strong>{' '}
                      {route.depart_mid || 'N/A'}
                    </p>

                    <p>
                      <strong>Middle arrival:</strong>{' '}
                      {route.arrive_mid || 'N/A'}
                    </p>
                  </div>
                )}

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

                {onShowFareBreakdown && (
                  <button
                    type="button"
                    onClick={() => onShowFareBreakdown(route)}
                  >
                    See fare breakdown
                  </button>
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
        </>
      )}
    </section>
  );
}
