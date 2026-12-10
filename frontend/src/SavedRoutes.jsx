// Saved Routes screen (See Saved Routes story).
// #312: lists each saved route as a card with its start, destination and the date it was saved.
// #314: "You have no saved routes" when the list is empty, and an alert when loading fails.
// #319: adds a "Search again" button on each saved route card.
import { useEffect, useState } from 'react'
import { savedOnText, savedRouteTrip, toSavedRouteList } from './savedRoutesData.js'
import './SavedRoutes.css'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000'
export const SAVED_ROUTES_URL = `${API_URL}/api/favorites`

export default function SavedRoutes({ authToken, onSearchAgain }) {
  const [routes, setRoutes] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let isCurrent = true

    async function load() {
      try {
        const response = await fetch(SAVED_ROUTES_URL, {
          headers: { Authorization: `Bearer ${authToken}` },
        })
        if (!response || !response.ok) throw new Error('Could not load')
        const data = await response.json()
        if (!isCurrent) return
        setRoutes(toSavedRouteList(data))
        setError('')
      } catch {
        if (!isCurrent) return
        setRoutes(null)
        setError('Saved routes could not be loaded. Try again later.')
      }
    }

    load()
    return () => {
      isCurrent = false
    }
  }, [authToken])

  return (
    <section className="saved-routes">
      <h1>Saved Routes</h1>

      {error && (
        <p className="message error" role="alert">
          {error}
        </p>
      )}

      {!error && !routes && <p className="saved-routes-note">Loading saved routes…</p>}

      {routes && routes.length === 0 && (
        <p className="saved-routes-empty">You have no saved routes</p>
      )}

      {routes && routes.length > 0 && (
        <ul className="saved-routes-list">
          {routes.map((route, index) => (
            <li key={route.journey_id ?? index}>
              <article className="route-card saved-route-card">
                <div className="saved-route-info">
                  <h3>{savedRouteTrip(route)}</h3>
                  {savedOnText(route) && (
                    <p className="saved-route-date">{savedOnText(route)}</p>
                  )}
                </div>
                <div className="saved-route-actions">
                  <button type="button" onClick={() => onSearchAgain?.(route)}>
                    Search again
                  </button>
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}