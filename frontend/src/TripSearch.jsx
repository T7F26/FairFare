// Trip Search screen (story R11 - Enter Starting Point)
// Task #57: the rider's Trip Search screen with the "From" field.
// Matches the prototype in the design document (Figure 155).
// The From field uses Ajani's StartingPointInput (#56), which searches
// addresses and stops and checks that the place is inside the GTA.

import { useState } from 'react'
import StartingPointInput from './StartingPointInput.jsx'
import './TripSearch.css'

export default function TripSearch() {
  // The chosen starting point is kept here so the Search button (R15) can use it.
  const [, setStartingPoint] = useState(null)

  return (
    <div className="trip-search">
      <h2>Find your trip</h2>

      <form onSubmit={(event) => event.preventDefault()}>
        <StartingPointInput onLocationSelect={setStartingPoint} />
      </form>
    </div>
  )
}
