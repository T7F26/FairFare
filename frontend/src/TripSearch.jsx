// Trip Search screen (story R11 - Enter Starting Point & story R12 - Enter Destination)
// Task #57: "From" field on Trip Search.
// Task #63: "To" field on Trip Search reusing StartingPointInput.

import { useState } from 'react'
import StartingPointInput from './StartingPointInput.jsx'
import RouteResults from './RouteResults.jsx'
import './TripSearch.css'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000'

export default function TripSearch() {
  // The chosen starting point is kept here so the Search button (R15) can use it.
  const [startingPoint, setStartingPoint] = useState(null)
  // The chosen destination is kept here for the "To" field (#63).
  const [destinationPoint, setDestinationPoint] = useState(null)
  const [departureTime, setDepartureTime] = useState('08:00')
  const[error, setError] =  useState('')
  // Which field is empty after Search is clicked ('from' or 'to'), so it can be highlighted.
  const [invalidField, setInvalidField] = useState('')
  const[isSearching, setIsSearching] = useState(false)
  const [results, setResults] = useState([])
  async function handleSearch(event){
    event.preventDefault()
    setError('')
    setInvalidField('')
    // Clear routes from an earlier search so they don't stay on screen if this one fails.
    setResults([])
    if(!startingPoint){
      setError('Enter a starting point')
      setInvalidField('from')
      return
    }
    if(!destinationPoint){
      setError('Enter a destination')
      setInvalidField('to')
      return
    }
    if(startingPoint && startingPoint.id === destinationPoint.id){
      setError("Start and destination can't be the same")
      return
    }
    setIsSearching(true)
    try{
      const today = new Date().toLocaleDateString('en-CA'); 
      const response = await fetch(`${API_URL}/api/search/routes`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          start_lat:startingPoint.lat,
          start_lon: startingPoint.lon,
          end_lat: destinationPoint.lat,
          end_lon: destinationPoint.lon,
          departure_time: departureTime+':00',
          travel_date:today
        })
      })

      const data = await response.json()

      if(!response.ok){
        throw new Error(data.message || 'Search failed')
      }
      setResults(data.routes)
    }catch(err){
      setError(err.message)
    }finally{
      setIsSearching(false)
    }
}

  return (
    <div className="trip-search">
      <h2>Find your trip</h2>

      <form onSubmit={handleSearch}>
        <StartingPointInput 
        invalid={invalidField === 'from'}
        onLocationSelect={(place) =>{
          setStartingPoint(place)
          setError('')
          setInvalidField('')
        }} />
        <StartingPointInput
          id="destination-point"
          label="To"
          ariaLabel="To"
          placeholder = "Enter a destination"
          invalid={invalidField === 'to'}
          onLocationSelect={(place)=>{
            setDestinationPoint(place)
            setError('')
            setInvalidField('')
          }}
        />
        <label className="time-input-label">
          Departure Time
          <input type="time" 
          value={departureTime} 
          onChange={(e)=> setDepartureTime(e.target.value)} 
          />
        </label>
        {error && <p className='message error' role="alert">✖ {error}</p>}
        <button type="submit" disabled={isSearching}>
          {isSearching ? 'Searching..': 'Search'}
        </button>
            </form>

      {results.length > 0 && <RouteResults routes={results} />}
    </div>
  )
}
