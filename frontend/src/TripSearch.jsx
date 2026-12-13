// Trip Search screen (story R11 - Enter Starting Point & story R12 - Enter Destination)
// Task #57: "From" field on Trip Search.
// Task #63: "To" field on Trip Search reusing StartingPointInput.
// Task #221: "Use my location" button on Trip Search.
// Task #418: Rider category dropdown on Trip Search.
// Task #79: Fare Breakdown screen for a chosen route (See Fare per Agency story).
// Task #320: savedTrip fills From and To with a saved route and searches right away (Search Saved Route Again).
// Task #223: "Use my location" messages under the From field (Use Current Location).

import { useEffect, useRef, useState } from 'react';
import StartingPointInput from './StartingPointInput.jsx';
import useStartingPoint from './useStartingPoint.js';
import { getSavedCategoryId, getSavedPaymentMethod } from './riderProfile.js';
import RouteResults from './RouteResults.jsx';
import RouteDetails from './RouteDetails.jsx';
import FareBreakdown from './FareBreakdown.jsx';
import { toSavedPlace } from './savedTrip.js';
import useLocationMessage from './useLocationMessage.js';
import './TripSearch.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

const PAST_DEPARTURE_ERROR = 'Choose a time from now on';
const TORONTO_DEPARTURE_CLOCK = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/Toronto',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

// True when the chosen departure time is earlier than now in Toronto.
function isPastDepartureTime(time) {
  // Compare minutes because the picker does not select seconds.
  return time !== '' && time < TORONTO_DEPARTURE_CLOCK.format(new Date());
}

// An empty ID uses the backend's Adult fare when categories are unavailable.
const ADULT_WITHOUT_CATEGORY_ID = { category_id: '', category_name: 'Adult' };

// A rider who is not a guest starts with the category saved on the Rider Profile screen.
// savedTrip = { start: { name, lat, lon }, end: { name, lat, lon } } from a saved route (#320).
export default function TripSearch({
  isGuest = false,
  authToken = '',
  savedTrip = null,
}) {
  const savedStart = toSavedPlace(savedTrip?.start);
  const savedEnd = toSavedPlace(savedTrip?.end);
  // The chosen starting point is kept here so the Search button (R15) can use it.
  const {
    startingPoint,
    fromInputKey,
    fromInitialPlace,
    selectStartingPoint,
    restoreSavedStartingPoint,
    beginCurrentLocationLookup,
  } = useStartingPoint(savedStart, clearLocationValidation);
  // The chosen destination is kept here for the "To" field (#63).
  const [destinationPoint, setDestinationPoint] = useState(savedEnd);
  const [departureTime, setDepartureTime] = useState('');
  const [riderCategories, setRiderCategories] = useState([
    ADULT_WITHOUT_CATEGORY_ID,
  ]);
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [error, setError] = useState('');
  // Which field is empty after Search is clicked ('from' or 'to'), so it can be highlighted.
  const [invalidField, setInvalidField] = useState('');
  // "Use my location" message under From (#223): blocked, outside the GTA, or not found.
  const locationMessage = useLocationMessage();
  const [isSearching, setIsSearching] = useState(false);
  // Track geolocation lookup state so the button shows status and disables while waiting (#221).
  const [isLocating, setIsLocating] = useState(false);
  const [results, setResults] = useState([]);
  const [taxiEstimate, setTaxiEstimate] = useState(null);
  // Keep sort order across selecting a route and returning via Back (#107).
  const [sortBy, setSortBy] = useState('lowest-fare');
  // The route whose details screen is open (#107), or null to show route results.
  const [selectedRoute, setSelectedRoute] = useState(null);
  // The route whose fare breakdown is open (#79), or null to show the route list.
  const [fareBreakdownRoute, setFareBreakdownRoute] = useState(null);

  useEffect(() => {
    let isCurrent = true;

    fetch(`${API_URL}/api/rider-categories`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!isCurrent || !data) return;
        const rows = Array.isArray(data) ? data : data.categories;
        if (Array.isArray(rows) && rows.length > 0) {
          const adult = rows.find(
            (cat) => String(cat.category_name || '').toLowerCase() === 'adult',
          );
          setRiderCategories(
            adult ? rows : [ADULT_WITHOUT_CATEGORY_ID, ...rows],
          );
          const savedId = isGuest ? '' : getSavedCategoryId();
          const saved = rows.find((cat) => String(cat.category_id) === savedId);
          setSelectedCategoryId(
            String(saved ? saved.category_id : (adult?.category_id ?? '')),
          );
        }
      })
      .catch(() => {
        // Keep the Adult fare available if the endpoint is unavailable.
      });

    return () => {
      isCurrent = false;
    };
  }, [isGuest]);

  function clearLocationValidation() {
    setError('');
    setInvalidField('');
  }

  function handleDepartureTimeChange(event) {
    const time = event.target.value;
    setDepartureTime(time);
    if (error === PAST_DEPARTURE_ERROR && !isPastDepartureTime(time)) {
      setError('');
    }
  }

  // Runs one search with the given From, To, Departure Time and rider category.
  async function runSearch({ start, destination, time, categoryId }) {
    setError('');
    setInvalidField('');
    // Clear routes from an earlier search so they don't stay on screen if this one fails.
    setResults([]);
    setTaxiEstimate(null);
    setSelectedRoute(null);
    setFareBreakdownRoute(null);
    if (!start) {
      setError('Enter a starting point');
      setInvalidField('from');
      return;
    }
    if (!destination) {
      setError('Enter a destination');
      setInvalidField('to');
      return;
    }
    if (start && start.id === destination.id) {
      setError("Start and destination can't be the same");
      return;
    }
    if (isPastDepartureTime(time)) {
      setError(PAST_DEPARTURE_ERROR);
      return;
    }
    setIsSearching(true);
    try {
      const selectedDepartureTime = time.length === 5 ? time + ':00' : time;
      const parsedCategoryId = Number(categoryId);
      const response = await fetch(`${API_URL}/api/search/routes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          start_lat: start.lat,
          start_lon: start.lon,
          end_lat: destination.lat,
          end_lon: destination.lon,
          ...(selectedDepartureTime
            ? { departure_time: selectedDepartureTime }
            : {}),
          // Guests always pay as PRESTO tap; riders use the method saved on their Rider Profile.
          payment_method: isGuest ? 'presto' : getSavedPaymentMethod(),
          ...(Number.isInteger(parsedCategoryId) && parsedCategoryId > 0
            ? { category_id: parsedCategoryId }
            : {}),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Search failed');
      }
      setResults(data.routes);
      setTaxiEstimate(data.taxi_estimate ?? null);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsSearching(false);
    }
  }

  // Request current browser coordinates when "Use my location" is clicked (#221).
  function handleUseMyLocation() {
    if (!navigator.geolocation?.getCurrentPosition) {
      // No location support in this browser (#223).
      locationMessage.showNotFound();
      return;
    }
    const lookup = beginCurrentLocationLookup();
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          // Show the message that matches the lookup's result (#223).
          const status = await lookup.resolve(position);
          if (status === 'outside-gta') locationMessage.showOutsideGTA();
          else if (status === 'not-found') locationMessage.showNotFound();
          else if (status === 'applied') locationMessage.clear();
        } finally {
          setIsLocating(false);
        }
      },
      (error) => {
        // Blocked (code 1) or no position / timeout, unless the lookup was already replaced (#223).
        if (lookup.cancel()) locationMessage.showError(error);
        setIsLocating(false);
      },
    );
  }

  function handleSearch(event) {
    event.preventDefault();
    runSearch({
      start: startingPoint,
      destination: destinationPoint,
      time: departureTime,
      categoryId: selectedCategoryId,
    });
  }

  // Search Saved Route Again (#320): restore both locations and search with today's fares.
  function restoreSavedTrip(trip) {
    const start = toSavedPlace(trip?.start);
    const destination = toSavedPlace(trip?.end);
    restoreSavedStartingPoint(start);
    setDestinationPoint(destination);
    if (!trip) return;

    setDepartureTime('');
    runSearch({
      start,
      destination,
      time: '',
      // The category list may still be loading, so use the rider's saved category directly.
      categoryId: isGuest ? '' : getSavedCategoryId(),
    });
  }

  const searchedSavedTrip = useRef(null);
  useEffect(() => {
    if (searchedSavedTrip.current === savedTrip) return;
    searchedSavedTrip.current = savedTrip;
    restoreSavedTrip(savedTrip);
    // Only a change to savedTrip should restore the fields and run a new search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedTrip]);

  return (
    <div className="trip-search">
      <h2>Find your trip</h2>

      {/* A partially cleared time input can have an empty value and fail native validation. */}
      <form onSubmit={handleSearch} noValidate>
        <StartingPointInput
          key={`from-${fromInputKey}`}
          initialPlace={fromInitialPlace}
          invalid={invalidField === 'from'}
          onLocationSelect={(place) => {
            selectStartingPoint(place);
            setError('');
            setInvalidField('');
            locationMessage.clear();
          }}
        />
        {/* Plain button under the From field styled by theme.css (#221). */}
        <button
          type="button"
          disabled={isLocating}
          onClick={handleUseMyLocation}
        >
          {isLocating ? 'Finding your location...' : 'Use my location'}
        </button>
        {locationMessage.message && (
          <p className="message error location-message" role="alert">
            {locationMessage.message}
          </p>
        )}
        <StartingPointInput
          key={savedEnd ? `to-${savedEnd.id}` : 'to'}
          initialPlace={savedEnd}
          id="destination-point"
          label="To"
          ariaLabel="To"
          placeholder="Enter a destination"
          invalid={invalidField === 'to'}
          onLocationSelect={(place) => {
            setDestinationPoint(place);
            setError('');
            setInvalidField('');
          }}
        />
        <label className="time-input-label">
          Departure Time
          <input
            aria-describedby="departure-time-hint"
            type="time"
            value={departureTime}
            onChange={handleDepartureTimeChange}
            aria-invalid={error === PAST_DEPARTURE_ERROR}
          />
        </label>
        <small id="departure-time-hint" className="departure-time-hint">
          {departureTime ? 'Clear the time to leave now.' : 'Now'}
        </small>
        <label className="rider-category-label" htmlFor="rider-category">
          Rider category
          <select
            id="rider-category"
            value={selectedCategoryId}
            onChange={(e) => setSelectedCategoryId(e.target.value)}
          >
            {riderCategories.map((category) => (
              <option
                key={category.category_id}
                value={String(category.category_id)}
              >
                {category.category_name}
              </option>
            ))}
          </select>
        </label>
        {error && (
          <p className="message error" role="alert">
            <span aria-hidden="true">✖ </span>
            {error}
          </p>
        )}
        <button type="submit" disabled={isSearching}>
          {isSearching ? 'Searching..' : 'Search'}
        </button>
      </form>

      {fareBreakdownRoute ? (
        <FareBreakdown
          route={fareBreakdownRoute}
          onBack={() => setFareBreakdownRoute(null)}
        />
      ) : selectedRoute ? (
        <RouteDetails
          route={selectedRoute}
          startPoint={startingPoint}
          endPoint={destinationPoint}
          authToken={authToken}
          onBack={() => setSelectedRoute(null)}
        />
      ) : (
        results.length > 0 && (
          <RouteResults
            routes={results}
            taxiEstimate={taxiEstimate}
            sortBy={sortBy}
            onSortChange={setSortBy}
            onSelectRoute={setSelectedRoute}
            onShowFareBreakdown={setFareBreakdownRoute}
          />
        )
      )}
    </div>
  );
}
