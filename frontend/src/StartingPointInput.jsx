
import { useState, useEffect, useRef } from 'react';
import './StartingPointInput.css';

const API_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:4000';

const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN;

// Approximate GTA bounding box
const GTA_BBOX = [-80.20, 43.25, -78.45, 44.55];

export default function StartingPointInput({ onLocationSelect }) {
  const [inputValue, setInputValue] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const debounceTimer = useRef(null);
  const selectedName = useRef(null);

  const handleInputChange = (e) => {
    const value = e.target.value;

    setInputValue(value);
    setError('');
    setSuggestions([]);

    if (onLocationSelect) {
      onLocationSelect(null);
    }

    selectedName.current = null;

    if (value.trim().length < 3) {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (inputValue === selectedName.current) return;

    if (inputValue.trim().length < 3) {
      setSuggestions([]);
      setIsLoading(false);
      return;
    }

    let ignore = false;

    debounceTimer.current = setTimeout(async () => {
      setIsLoading(true);
      setError('');

      try {
        const mapboxUrl =
          `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(inputValue)}.json?` +
          new URLSearchParams({
            access_token: MAPBOX_TOKEN || '',
            autocomplete: 'true',
            limit: '5',
            bbox: GTA_BBOX.join(','),
          });

        const backendUrl =
          `${API_URL}/api/stops/search?q=${encodeURIComponent(inputValue)}`;

        const [mapboxResult, backendResult] =
          await Promise.allSettled([
            fetch(mapboxUrl),
            fetch(backendUrl),
          ]);

        if (ignore) return;

        let mapboxSuggestions = [];
        let stopSuggestions = [];
        let hadApiError = false;

        if (
          mapboxResult.status === 'fulfilled' &&
          mapboxResult.value.ok
        ) {
          const data = await mapboxResult.value.json();

          mapboxSuggestions = (data.features || []).map(
            (place) => ({
              id: place.id,
              name: place.place_name,
              type: 'address',
              lat: place.center[1],
              lon: place.center[0],
            })
          );
        } else {
          hadApiError = true;
        }

        if (
          backendResult.status === 'fulfilled' &&
          backendResult.value.ok
        ) {
          const data = await backendResult.value.json();

          if (Array.isArray(data)) {
            stopSuggestions = data.map((stop) => ({
              id: stop.stop_id,
              name: stop.stop_name,
              type: 'stop',
              lat: stop.stop_lat,
              lon: stop.stop_lon,
            }));
          }
        } else {
          hadApiError = true;
        }

        if (ignore) return;

        const combined = [
          ...stopSuggestions,
          ...mapboxSuggestions,
        ];

        setSuggestions(combined);

        if (combined.length === 0) {
          setError(
            hadApiError
              ? 'An error occurred while searching.'
              : 'Location not found.'
          );
        } else {
          setError('');
        }
      } catch (err) {
        if (!ignore) {
          setError('An error occurred while searching.');
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }, 400);

    return () => {
      ignore = true;
      clearTimeout(debounceTimer.current);
    };
  }, [inputValue]);

  const handleSuggestionClick = (place) => {
    const [minLon, minLat, maxLon, maxLat] = GTA_BBOX;

    const lat = Number(place.lat);
    const lon = Number(place.lon);

    // Reject locations outside the GTA
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < minLat ||
      lat > maxLat ||
      lon < minLon ||
      lon > maxLon
    ) {
      setError('FairFare only covers the GTA.');
      setSuggestions([]);
      selectedName.current = null;

      if (onLocationSelect) {
        onLocationSelect(null);
      }

      return;
    }

    selectedName.current = place.name;

    setInputValue(place.name);
    setSuggestions([]);
    setError('');

    if (onLocationSelect) {
      onLocationSelect(place);
    }
  };

  return (
    <div className="starting-point-container">
      <label htmlFor="starting-point">
        Starting Point
      </label>

      <input
        id="starting-point"
        type="text"
        value={inputValue}
        onChange={handleInputChange}
        placeholder="Enter an address or stop name"
        autoComplete="off"
      />

      {isLoading && (
        <p className="status-message">
          Searching...
        </p>
      )}

      {error && (
        <p className="message error" role="alert">
          {error}
        </p>
      )}

      {suggestions.length > 0 && (
        <ul className="suggestions-list">
          {suggestions.map((place) => (
            <li
              key={`${place.type}-${place.id}`}
              className="suggestion-item"
              onClick={() => handleSuggestionClick(place)}
            >
              {place.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
