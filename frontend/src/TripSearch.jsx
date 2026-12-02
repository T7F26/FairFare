// Trip Search screen (story R11 - Enter Starting Point & story R12 - Enter Destination)
// Task #57: "From" field on Trip Search.
// Task #63: "To" field on Trip Search reusing StartingPointInput.

import { useState } from 'react'
import StartingPointInput from './StartingPointInput.jsx'
import RouteResults from './RouteResults.jsx'
import './TripSearch.css'

export default function TripSearch() {
  // The chosen starting point is kept here so the Search button (R15) can use it.
  const [startingPoint, setStartingPoint] = useState(null)
  // The chosen destination is kept here for the "To" field (#63).
  const [destinationPoint, setDestinationPoint] = useState(null)
  const[error, setError] =  useState('')
  const[isSearching, setIsSearching] = useState(false)
  const [showResults, setShowResults] = useState(false)
  function handleSearch(event){
    event.preventDefault()
    setError('')
    if(!destinationPoint){
      setError('Enter a destination')
      return
    }
    if(startingPoint && startingPoint.id === destinationPoint.id){
      setError("Start and destination can't be the same")
      return
    }
    setIsSearching(true)
    console.log('Searching trip from', startingPoint,'to', destinationPoint)

    setTimeout(() => {
  setIsSearching(false)
  setShowResults(true)
}, 1000)
  }

  return (
    <div className="trip-search">
      <h2>Find your trip</h2>

      <form onSubmit={handleSearch}>
        <StartingPointInput 
        onLocationSelect={(place) =>{
          setStartingPoint(place)
          setError('')
        }} />
        <StartingPointInput
          id="destination-point"
          label="To"
          ariaLabel="To"
          placeholder = "Enter a destination"
          onLocationSelect={(place)=>{
            setDestinationPoint(place)
            setError('')
          }}
        />
        {error && <p className='message error' role="alert">✖ {error}</p>}
        <button type="submit" disabled={isSearching}>
          {isSearching ? 'Searching..': 'Search'}
        </button>
            </form>

      {showResults && <RouteResults />}
    </div>
  )
}