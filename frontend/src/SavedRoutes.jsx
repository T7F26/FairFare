// Saved Routes screen (See Saved Routes story).
// #312: lists each saved route as a card with its start, destination and the date it was saved.
// #314: "You have no saved routes" when the list is empty, and an alert when loading fails.
// #319: adds a "Search again" button on each saved route card.
// #325: adds a "Delete" button and inline confirmation on each saved route card.
// #327: shows "Route deleted" after a delete and an error message when it fails.
import { useEffect, useState } from 'react';
import {
  savedOnText,
  savedRouteTrip,
  toSavedRouteList,
} from './savedRoutesData.js';
import { getDeleteRouteMessage } from './deleteRouteMessages.js';
import './SavedRoutes.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
export const SAVED_ROUTES_URL = `${API_URL}/api/favorites`;

// A stable React key for a saved route.
function routeKey(route, index) {
  return route.journey_id ?? route.id ?? index;
}

// Saved Routes screen: the rider's saved routes with Search again and Delete.
export default function SavedRoutes({ authToken, onSearchAgain }) {
  const [routes, setRoutes] = useState(null);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [confirmingKey, setConfirmingKey] = useState(null);
  const [deletingKey, setDeletingKey] = useState(null);

  useEffect(() => {
    let isCurrent = true;

    async function load() {
      try {
        const response = await fetch(SAVED_ROUTES_URL, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (!response || !response.ok) throw new Error('Could not load');
        const data = await response.json();
        if (!isCurrent) return;
        setRoutes(toSavedRouteList(data));
        setError('');
      } catch {
        if (!isCurrent) return;
        setRoutes(null);
        setError('Saved routes could not be loaded. Try again later.');
      }
    }

    load();
    return () => {
      isCurrent = false;
    };
  }, [authToken]);

  async function handleConfirmDelete(route, key) {
    const journeyId = route?.journey_id ?? route?.id;
    if (!journeyId) {
      setError(getDeleteRouteMessage('error'));
      return;
    }

    setDeletingKey(key);
    setError('');
    setStatusMessage('');

    try {
      const response = await fetch(`${SAVED_ROUTES_URL}/${journeyId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });

      if (!response || response.status !== 204) {
        throw new Error('Delete failed');
      }

      setConfirmingKey(null);
      const remaining = Array.isArray(routes)
        ? routes.filter((item, idx) => routeKey(item, idx) !== key).length
        : 0;
      // When the last route is deleted, the empty list already says "You have no saved routes".
      setStatusMessage(
        remaining > 0 ? getDeleteRouteMessage('success', remaining) : '',
      );
      setRoutes((prev) =>
        Array.isArray(prev)
          ? prev.filter((item, idx) => routeKey(item, idx) !== key)
          : prev,
      );
    } catch {
      setError(getDeleteRouteMessage('error'));
    } finally {
      setDeletingKey(null);
    }
  }

  return (
    <section className="saved-routes">
      <h1>Saved Routes</h1>

      {statusMessage && <p className="status-message">{statusMessage}</p>}

      {error && (
        <p className="message error" role="alert">
          {error}
        </p>
      )}

      {!error && !routes && (
        <p className="saved-routes-note">Loading saved routes…</p>
      )}

      {routes && routes.length === 0 && (
        <p className="saved-routes-empty">You have no saved routes</p>
      )}

      {routes && routes.length > 0 && (
        <ul className="saved-routes-list">
          {routes.map((route, index) => {
            const key = routeKey(route, index);
            const isConfirming = confirmingKey === key;
            const isDeleting = deletingKey === key;

            return (
              <li key={key}>
                <article className="route-card saved-route-card">
                  <div className="saved-route-info">
                    <h3>{savedRouteTrip(route)}</h3>
                    {savedOnText(route) && (
                      <p className="saved-route-date">{savedOnText(route)}</p>
                    )}
                  </div>
                  <div className="saved-route-actions">
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => onSearchAgain?.(route)}
                    >
                      Search again
                    </button>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => {
                        setError('');
                        setStatusMessage('');
                        setConfirmingKey(key);
                      }}
                    >
                      Delete
                    </button>
                  </div>

                  {isConfirming && (
                    <div className="saved-route-confirm">
                      <p>Delete this route?</p>
                      <div className="saved-route-actions">
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => handleConfirmDelete(route, key)}
                        >
                          {isDeleting ? 'Deleting…' : 'Yes, delete'}
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => setConfirmingKey(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
