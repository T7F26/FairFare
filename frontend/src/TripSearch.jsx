import { useEffect, useState } from 'react'
import StartingPointInput from './StartingPointInput.jsx'
import { getSavedCategoryId, getSavedPaymentMethod } from './riderProfile.js'
import RouteResults from './RouteResults.jsx'
import RouteDetails from './RouteDetails.jsx'
import FareBreakdown from './FareBreakdown.jsx'
import './TripSearch.css'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000'

const PAST_DEPARTURE_ERROR = 'Choose a time from now on'
const TORONTO_DEPARTURE_CLOCK = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/Toronto',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function isPastDepartureTime(time) {
  return time !== '' && time < TORONTO_DEPARTURE_CLOCK.format(new Date())
}

const ADULT_WITHOUT_CATEGORY_ID = { category_id: '', category_name: 'Adult' }

export default function TripSearch({ isGuest = false }) {
  const [startingPoint, setStartingPoint] = useState(null)
  const [destinationPoint, setDestinationPoint] = useState(null)
  const [departureTime, setDepartureTime] = useState('')
  const [riderCategories, setRiderCategories] = useState([ADULT_WITHOUT_CATEGORY_ID])
  const [selectedCategoryId, setSelectedCategoryId] = useState('')
  const [error, setError] = useState('')
  const [invalidField, setInvalidField] = useState('')
  const [isSearching, setIsSearching] = useState(false)
  const [results, setResults] = useState([])
  const [taxiEstimate, setTaxiEstimate] = useState(null)
  const [sortBy, setSortBy] = useState('lowest-fare')
  const [selectedRoute, setSelectedRoute] = useState(null)
  const [fareBreakdownRoute, setFareBreakdownRoute] = useState(null)

  useEffect(() => {
    let isCurrent = true

    fetch(`${API_URL}/api/rider-categories`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!isCurrent || !data) return
        const rows = Array.isArray(data) ? data : data.categories
        if (Array.isArray(rows) && rows.length > 0) {
          const adult = rows.find(
            (cat) => String(cat.category_name || '').toLowerCase() === 'adult'
          )
          setRiderCategories(adult ? rows : [ADULT_WITHOUT_CATEGORY_ID, ...rows])
          const savedId = isGuest ? '' : getSavedCategoryId()
          const saved = rows.find((cat) => String(cat.category_id) === savedId)
          setSelectedCategoryId(String(saved ? saved.category_id : adult?.category_id ?? ''))
        }
      })
      .catch(() => {})

    return () => {
      isCurrent = false
    }
  }, [isGuest])

  function handleDepartureTimeChange(event) {
    const time = event.target.value
    setDepartureTime(time)
    if (error === PAST_DEPARTURE_ERROR && !isPastDepartureTime(time)) {
      setError('')
    }
  }

  async function handleSearch(event) {
    event.preventDefault()
    setError('')
    setInvalidField('')
    setResults([])
    setTaxiEstimate(null)
    setSelectedRoute(null)
    setFareBreakdownRoute(null)
    if (!startingPoint) {
      setError('Enter a starting point')
      setInvalidField('from')
      return
    }
    if (!destinationPoint) {
      setError('Enter a destination')
      setInvalidField('to')
      return
    }
    if (startingPoint && startingPoint.id === destinationPoint.id) {
      setError("Start and destination can't be the same")
      return
    }
    if (isPastDepartureTime(departureTime)) {
      setError(PAST_DEPARTURE_ERROR)
      return
    }
    setIsSearching(true)
    try {
      const selectedDepartureTime = departureTime.length === 5 ? departureTime + ':00' : departureTime
      const parsedCategoryId = Number(selectedCategoryId)
      const response = await fetch(`${API_URL}/api/search/routes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          start_lat: startingPoint.lat,
          start_lon: startingPoint.lon,
          end_lat: destinationPoint.lat,
          end_lon: destinationPoint.lon,
          ...(selectedDepartureTime ? { departure_time: selectedDepartureTime } : {}),
          payment_method: isGuest ? 'presto' : getSavedPaymentMethod(),
          ...(Number.isInteger(parsedCategoryId) && parsedCategoryId > 0
            ? { category_id: parsedCategoryId }
            : {}),
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Search failed')
      }
      setResults(data.routes)
      setTaxiEstimate(data.taxi_estimate ?? null)
    } catch (err) {
      setError(err.message)
    } finally {
      setIsSearching(false)
    }
  }

  return (
    <div className="trip-search">
      <h2>Find your trip</h2>

      <form onSubmit={handleSearch} noValidate>
        <StartingPointInput
          invalid={invalidField === 'from'}
          onLocationSelect={(place) => {
            setStartingPoint(place)
            setError('')
            setInvalidField('')
          }}
        />
        <StartingPointInput
          id="destination-point"
          label="To"
          ariaLabel="To"
          placeholder="Enter a destination"
          invalid={invalidField === 'to'}
          onLocationSelect={(place) => {
            setDestinationPoint(place)
            setError('')
            setInvalidField('')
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
              <option key={category.category_id} value={String(category.category_id)}>
                {category.category_name}
              </option>
            ))}
          </select>
        </label>
        {error && (
          <p className="message error" role="alert">
            <span aria-hidden="true">✖ </span>{error}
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
  )
}