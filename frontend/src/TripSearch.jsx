
import { useState } from 'react'
import StartingPointInput from './StartingPointInput.jsx'
import './TripSearch.css'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000'

export default function TripSearch() {
  const [startingPoint, setStartingPoint] = useState(null)
  const [destinationPoint, setDestinationPoint] = useState(null)
  const [departureTime, setDepartureTime] = useState('08:00')
  const [error, setError] = useState('')
  const [invalidField, setInvalidField] = useState('')
  const [isSearching, setIsSearching] = useState(false)
  const [, setResults] = useState([])

  async function handleSearch(event) {
    event.preventDefault()
    setError('')
    setInvalidField('')
    setResults([])

    // Issue #68: Validate the starting point
    if (!startingPoint) {
      setError('Enter a starting point')
      setInvalidField('from')
      return
    }

    // Issue #68: Validate the destination
    if (!destinationPoint) {
      setError('Enter a destination')
      setInvalidField('to')
      return
    }

    if (startingPoint.id === destinationPoint.id) {
      setError("Start and destination can't be the same")
      return
    }

    setIsSearching(true)

    try {
      const today = new Date().toLocaleDateString('en-CA')

      const response = await fetch(`${API_URL}/api/search/routes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          start_lat: startingPoint.lat,
          start_lon: startingPoint.lon,
          end_lat: destinationPoint.lat,
          end_lon: destinationPoint.lon,
          departure_time: `${departureTime}:00`,
          travel_date: today,
        }),
      })

      const data = await response.json()

      // Issue #68: Handle the backend's no-routes response
      if (response.status === 404 && data.code === 'NO_ROUTES_FOUND') {
        setError('No routes found for this time')
        return
      }

      if (!response.ok) {
        throw new Error(data.message || 'Search failed')
      }

      // Also handle an empty routes array
      if (!Array.isArray(data.routes) || data.routes.length === 0) {
        setError('No routes found for this time')
        return
      }

      setResults(data.routes)
    } catch (err) {
      setError(err.message || 'An error occurred while searching for routes.')
    } finally {
      setIsSearching(false)
    }
  }

  return (
    <div className="trip-search">
      <h2>Find your trip</h2>

      <form onSubmit={handleSearch}>
        <StartingPointInput
          invalid={invalidField === 'from'}
          onLocationSelect={(place) => {
            setStartingPoint(place)
            setError('')
            setInvalidField('')
          }}
        />

        <StartingPointInput
          invalid={invalidField === 'to'}
          id="destination-point"
          label="To"
          ariaLabel="To"
          placeholder="Enter a destination"
          onLocationSelect={(place) => {
            setDestinationPoint(place)
            setError('')
            setInvalidField('')
          }}
        />

        <label className="time-input-label">
          Departure Time
          <input
            type="time"
            value={departureTime}
            onChange={(event) => setDepartureTime(event.target.value)}
          />
        </label>

        {error && (
          <p className="message error" role="alert">
            ✖ {error}
          </p>
        )}

        <button type="submit" disabled={isSearching}>
          {isSearching ? 'Searching...' : 'Search'}
        </button>
      </form>
    </div>
  )
}
