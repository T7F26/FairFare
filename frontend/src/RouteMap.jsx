// Route map (See Route on Map story, task #292).
// Leaflet with react-leaflet and free OpenStreetMap tiles (no API key).
// legs: a list of legs, each a list of [lat, lon] points. The map zooms to fit all of them.
// Other map pieces (stops, transfers) can be passed as children, e.g. <Marker icon={makeMarkerIcon('stop')} />.
import { useEffect } from 'react'
import { MapContainer, Marker, Polyline, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './RouteMap.css'
import {
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  OSM_ATTRIBUTION,
  OSM_TILE_URL,
  allPoints,
  cleanLegs,
  makeMarkerIcon,
} from './mapHelpers.js'

// Zooms the map so every point of every leg is visible.
function FitToLegs({ points }) {
  const map = useMap()
  const pointsKey = JSON.stringify(points)

  useEffect(() => {
    const list = JSON.parse(pointsKey)
    if (list.length === 0) return
    if (list.length === 1) {
      map.setView(list[0], 15)
      return
    }
    map.fitBounds(L.latLngBounds(list), { padding: [24, 24] })
  }, [map, pointsKey])

  return null
}

export default function RouteMap({ legs = [], children, className = '' }) {
  const cleaned = cleanLegs(legs)
  const points = allPoints(cleaned)
  const start = points[0]
  const end = points[points.length - 1]

  return (
    <div className={`route-map ${className}`.trim()} data-testid="route-map">
      <MapContainer
        center={start || DEFAULT_CENTER}
        zoom={DEFAULT_ZOOM}
        scrollWheelZoom={false}
        className="route-map-container"
      >
        <TileLayer url={OSM_TILE_URL} attribution={OSM_ATTRIBUTION} />

        {cleaned.map((leg, index) => (
          <Polyline
            key={index}
            positions={leg}
            // Leaflet only applies className when the line is created, so it is passed directly here.
            className={`route-map-leg route-map-leg-${index + 1}`}
          />
        ))}

        {start && <Marker position={start} icon={makeMarkerIcon('start')} title="Start" />}
        {end && points.length > 1 && (
          <Marker position={end} icon={makeMarkerIcon('end')} title="Destination" />
        )}

        {children}

        <FitToLegs points={points} />
      </MapContainer>
    </div>
  )
}
