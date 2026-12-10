import { useState, useEffect, useRef } from "react";
import './StartingPointInput.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN;
const GTA_POLYGON = [
    [-80.00, 43.65], [-80.00, 43.85], [-79.80, 44.15], [-79.55, 44.35], [-79.20, 44.30],
    [-78.60, 44.15], [-78.45, 43.95], [-78.70, 43.85], [-79.00, 43.80], [-79.75, 43.25],
    [-79.85, 43.30], [-79.95, 43.50], [-80.00, 43.65]
];
const MIN_RELEVANCE = 0.75;
const normalize = (text = '') =>
    text.toLowerCase()
        .replace(/\bcenter\b/g, 'centre')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
const matchesQuery = (query, text) =>
    normalize(query).split(' ').every(word => normalize(text).includes(word));
function isPointInGTA(lon, lat) {
    let inside = false;
    for (let i = 0, j = GTA_POLYGON.length - 1; i < GTA_POLYGON.length; j = i++) {
        const xi = GTA_POLYGON[i][0], yi = GTA_POLYGON[i][1];
        const xj = GTA_POLYGON[j][0], yj = GTA_POLYGON[j][1];
        const intersect = ((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
}

export default function StartingPointInput({
    onLocationSelect,
    id = "starting-point",
    label = "From",
    ariaLabel = "From",
    placeholder = "Enter an address or stop name",
    invalid = false,
    // A saved place to show in the box (Search Saved Route Again, #320).
    // Its name is treated as already chosen, so the suggestion list does not open.
    initialPlace = null
}) {
    const [inputValue, setInputValue] = useState(initialPlace?.name ?? '');
    const [suggestions, setSuggestions] = useState([]);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');
    const debounceTimer = useRef(null);
    const selectedName = useRef(initialPlace?.name ?? null);

    const handleInputChange = (e) => {
        const value = e.target.value;
        setInputValue(value);
        setError('');
        if (onLocationSelect) onLocationSelect(null);
        selectedName.current = null;
        setSuggestions([]);
        if (value.trim().length < 3) {
            setIsLoading(false);
            if (debounceTimer.current) clearTimeout(debounceTimer.current);
        }
    };

    useEffect(() => {
        if (inputValue === selectedName.current) return;
        if (inputValue.trim().length < 3) return;

        let ignore = false;
        if (debounceTimer.current) clearTimeout(debounceTimer.current);

        debounceTimer.current = setTimeout(async () => {
            setIsLoading(true);
            setError('');
            try {
                const mapboxurl = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(inputValue)}.json?` +
                    new URLSearchParams({
                        access_token: MAPBOX_TOKEN,
                        autocomplete: 'true',
                        limit: '10',
                        country: 'ca',
                        proximity: '-79.38,43.65',
                    });
                const backendurl = `${API_URL}/api/stops/search?q=${encodeURIComponent(inputValue)}`;
                const poiUrl = 'https://api.mapbox.com/search/searchbox/v1/forward?' +
                    new URLSearchParams({
                        q: inputValue,
                        access_token: MAPBOX_TOKEN,
                        types: 'poi',
                        auto_complete: 'true',
                        limit: '10',
                        country: 'ca',
                        language: 'en',
                        proximity: '-79.38,43.65',
                    });
                const [mapboxResult, backendResult, poiResult] = await Promise.allSettled([
                    fetch(mapboxurl),
                    fetch(backendurl),
                    fetch(poiUrl)
                ]);
                if (ignore) return;
                let mapboxSuggestions = [];
                let stopSuggestions = [];
                let poiSuggestions = [];
                let hadApiError = false;
                let hadOutsideMatch = false;
                let topIsOutside = false;

                if (mapboxResult.status === 'fulfilled' && mapboxResult.value.ok) {
                    const mapboxData = await mapboxResult.value.json();
                    const features = (mapboxData.features || []).filter(f => (f.relevance ?? 1) >= MIN_RELEVANCE);
                    topIsOutside = features.length > 0 && !isPointInGTA(features[0].center[0], features[0].center[1]);

                    mapboxSuggestions = features
                        .filter(f => {
                            const isInside = isPointInGTA(f.center[0], f.center[1]);
                            if (!isInside) hadOutsideMatch = true;
                            return isInside;
                        })
                        .map(f => ({
                            id: f.id,
                            name: f.place_name,
                            type: 'address',
                            lat: f.center[1],
                            lon: f.center[0]
                        }));
                } else {
                    hadApiError = true;
                }
                if (backendResult.status === 'fulfilled' && backendResult.value.ok) {
                    const backendData = await backendResult.value.json();
                    if (Array.isArray(backendData)) {
                        stopSuggestions = backendData
                            .filter(s => {
                                const isInside = isPointInGTA(Number(s.stop_lon), Number(s.stop_lat));
                                if (!isInside) hadOutsideMatch = true;
                                return isInside;
                            })
                            .map(s => ({
                                id: s.stop_id,
                                name: s.stop_name,
                                type: 'stop',
                                lat: Number(s.stop_lat),
                                lon: Number(s.stop_lon)
                            }));
                    }
                } else {
                    hadApiError = true;
                }
                if (poiResult.status === 'fulfilled' && poiResult.value.ok) {
                    const poiData = await poiResult.value.json();
                    poiSuggestions = (poiData.features || [])
                        .filter(f =>
                            matchesQuery(inputValue, `${f.properties.name} ${f.properties.full_address ?? ''}`) &&
                            isPointInGTA(...f.geometry.coordinates))
                        .map(f => {
                            const { name, full_address, mapbox_id } = f.properties;
                            if (normalize(name) === normalize(inputValue)) topIsOutside = false;
                            return {
                                id: mapbox_id,
                                name: full_address ? `${name}, ${full_address}` : name,
                                type: 'poi',
                                lat: f.geometry.coordinates[1],
                                lon: f.geometry.coordinates[0]
                            };
                        });
                } else {
                    hadApiError = true;
                }
                if (ignore) return;
                const combined = [...poiSuggestions, ...stopSuggestions, ...mapboxSuggestions];
                setSuggestions(topIsOutside ? [] : combined);
                if (topIsOutside) {
                    setError('Location is outside the GTA. FairFare only covers the GTA.');
                } else if (combined.length === 0) {
                    if (hadApiError) {
                        setError('An error occurred while searching.');
                    } else if (hadOutsideMatch) {
                        setError('Location is outside the GTA. FairFare only covers the GTA.');
                    } else {
                        setError('Location not found.');
                    }
                }
            } catch {
                if (!ignore) {
                    setError('An error occurred while searching.');
                }
            } finally {
                if (!ignore) setIsLoading(false);
            }
        }, 400);
        return () => {
            ignore = true;
            clearTimeout(debounceTimer.current);
            setIsLoading(false);
        };
    }, [inputValue]);

    const handleSuggestionClick = (place) => {
        selectedName.current = place.name;
        setInputValue(place.name);
        setSuggestions([]);
        setError('');
        if (onLocationSelect) onLocationSelect(place);
    };

    return (
        <div className="starting-point-container">
            <label htmlFor={id}>{label}</label>
            <input
                id={id}
                type="text"
                value={inputValue}
                onChange={handleInputChange}
                placeholder={placeholder}
                autoComplete="off"
                aria-label={ariaLabel}
                aria-invalid={invalid}
            />
            {isLoading && <p className="status-message">Searching...</p>}
            {error && <p className="message error">✖ {error}</p>}
            {suggestions.length > 0 && (
                <ul className="suggestions-list">
                    {suggestions.map((place) => (
                        <li key={`${place.type}-${place.id}`} onClick={() => handleSuggestionClick(place)} className="suggestion-item">
                            {place.name}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
