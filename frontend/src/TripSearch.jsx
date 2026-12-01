// Trip Search screen (story R11 - Enter Starting Point & story R12 - Enter Destination)
// Task #57: "From" field on Trip Search.
// Task #63: "To" field on Trip Search reusing StartingPointInput.

import { useState } from 'react'
import StartingPointInput from './StartingPointInput.jsx'
import './TripSearch.css'

export default function TripSearch() {
  // The chosen starting point is kept here so the Search button (R15) can use it.
  const [, setStartingPoint] = useState(null)
  // The chosen destination is kept here for the "To" field (#63).
  const [, setDestinationPoint] = useState(null)

  return (
    <div className="trip-search">
      <h2>Find your trip</h2>

      <form onSubmit={(event) => event.preventDefault()}>
        <StartingPointInput onLocationSelect={setStartingPoint} />
        <StartingPointInput
          id="destination-point"
          label="To"
          ariaLabel="To"
          onLocationSelect={setDestinationPoint}
        />
      </form>
    </div>
  )
}