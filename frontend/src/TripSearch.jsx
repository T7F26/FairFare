// Trip Search screen (story R11 - Enter Starting Point)
// Task #57: the rider's Trip Search screen with the "From" field.
// The From field uses Ajani's StartingPointInput (#56), which searches
// addresses and stops and checks that the place is inside the GTA.

import { useState } from 'react'
import StartingPointInput from './StartingPointInput.jsx'
import './TripSearch.css'

export default function TripSearch() {
  const [startingPoint, setStartingPoint] = useState(null)

  return (
    <div className="trip-search">
      <h2>Trip Search</h2>
      <p className="intro">Find the cheapest way to make your trip on GTA transit.</p>

      <form onSubmit={(event) => event.preventDefault()}>
        <fieldset>
          <legend>From</legend>
          <StartingPointInput onLocationSelect={setStartingPoint} />
        </fieldset>
      </form>

      {startingPoint && (
        <p className="selected-place">
          Starting from: <strong>{startingPoint.name}</strong>
        </p>
      )}
    </div>
  )
}
