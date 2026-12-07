import FareTests from './FareTests.jsx'
import GuestSavedRoutes from './GuestSavedRoutes.jsx'
import { useState } from 'react'
import ImportData from './ImportData.jsx'
import MainScreen from './MainScreen.jsx'
import ReviewUpdates from './ReviewUpdates.jsx'
import RiderCategories from './RiderCategories.jsx'
import RiderProfile from './RiderProfile.jsx'
import TripSearch from './TripSearch.jsx'

function App() {
  // The app opens on the Main Screen (#50). "Continue as guest" opens Find your trip.
  const [view, setView] = useState('main')
  const [screen, setScreen] = useState('import')
  // True once the rider chose "Continue as guest", for the other guest tasks to use.
  const [isGuest, setIsGuest] = useState(false)

  // Main Screen
  if (view === 'main') {
    return (
      <>
        <nav className="admin-nav">
          <button
            type="button"
            onClick={() => setView('admin')}
          >
            Admin
          </button>
        </nav>

        <MainScreen
          onContinueAsGuest={() => {
            setIsGuest(true)
            setView('rider')
          }}
          onOpenProfile={() => {
            setIsGuest(false)
            setView('profile')
          }}
        />
      </>
    )
  }

  // Rider Profile screen (Select Rider Category story)
  if (view === 'profile') {
    return (
      <>
        <nav className="admin-nav">
          <button type="button" onClick={() => setView('main')}>
            Main Screen
          </button>
          <button type="button" onClick={() => setView('admin')}>
            Admin
          </button>
        </nav>
        <RiderProfile
          onFindTrip={() => {
            setIsGuest(false)
            setView('rider')
          }}
        />
      </>
    )
  }

  // Rider screen
  if (view === 'rider') {
    return (
      <>
        <nav className="admin-nav">
          <button
            type="button"
            onClick={() => setView('main')}
          >
            Main Screen
          </button>

          <button
            type="button"
            onClick={() => setView('admin')}
          >
            Admin
          </button>
        </nav>
        {isGuest && <GuestSavedRoutes />}
        <TripSearch isGuest={isGuest} />

        {/* Route Results Screen - Issue #69 */}
        
      </>
    )
  }

  // Admin screens
  return (
    <>
      <nav className="admin-nav">
        <button
          type="button"
          onClick={() => setView('rider')}
        >
          Trip Search
        </button>

        <button
          type="button"
          onClick={() => setScreen('import')}
          disabled={screen === 'import'}
        >
          Import Data
        </button>

        <button
          type="button"
          onClick={() => setScreen('review')}
          disabled={screen === 'review'}
        >
          Review Updates
        </button>

        <button
          type="button"
          onClick={() => setScreen('fare-tests')}
          disabled={screen === 'fare-tests'}
        >
          Fare Tests
        </button>

        <button
          type="button"
          onClick={() => setScreen('categories')}
          disabled={screen === 'categories'}
        >
          Rider Categories
        </button>
      </nav>

      {screen === 'import' && <ImportData />}

      {screen === 'review' && (
        <ReviewUpdates
          onBackToImport={() => setScreen('import')}
        />
      )}

      {screen === 'fare-tests' && <FareTests />}

      {screen === 'categories' && <RiderCategories />}
    </>
  )
}

export default App