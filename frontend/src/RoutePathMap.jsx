import { Polyline } from 'react-leaflet';
import RouteMap from './RouteMap.jsx';

// Draws the selected route on the map from its stop coordinates.
export default function RoutePathMap({ path }) {
  const legs = path.map(({ points }) => points);
  const transfers = [];
  const transferMarkers = [];

  // Nearby transfer stops can differ. Link only their two known endpoints.
  for (let index = 1; index < legs.length; index++) {
    const alighting = legs[index - 1].at(-1);
    const boarding = legs[index][0];
    if (alighting[0] !== boarding[0] || alighting[1] !== boarding[1]) {
      transfers.push({ index, points: [alighting, boarding] });
    }
    transferMarkers.push({
      name:
        path[index - 1]?.stops?.at(-1)?.stop_name ||
        path[index]?.stops?.[0]?.stop_name,
      position: alighting,
    });
  }

  return (
    <>
      <RouteMap
        legs={legs}
        startName={path?.[0]?.stops?.[0]?.stop_name || ''}
        endName={path?.at(-1)?.stops?.at(-1)?.stop_name || ''}
        transfers={transferMarkers}
      >
        {transfers.map(({ index, points }) => (
          <Polyline
            key={index}
            positions={points}
            className="route-map-leg route-map-transfer"
            dashArray="5 7"
          />
        ))}
      </RouteMap>
      {transfers.length > 0 && (
        <p>
          Dashed lines show connections between transfer stops. Walking paths
          are not shown.
        </p>
      )}
    </>
  );
}
