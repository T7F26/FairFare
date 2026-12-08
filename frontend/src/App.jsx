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

  // The same menu is shown on every screen, so riders and admins can reach any part of the app.
  const menu = (
    <nav className="app-nav" aria-label="FairFare menu">
      <span className="app-nav-brand">FairFare</span>
      <MenuButton current={view === 'main'} onClick={() => setView('main')}>
        Home
      </MenuButton>
      <MenuButton current={view === 'rider'} onClick={() => setView('rider')}>
        Find a trip
      </MenuButton>
      <MenuButton
        current={view === 'profile'}
        onClick={() => {
          setIsGuest(false)
          setView('profile')
        }}
      >
        My Profile
      </MenuButton>
      <MenuButton current={view === 'admin'} onClick={() => setView('admin')}>
        Admin
      </MenuButton>
    </nav>
  )

  // Main Screen
  if (view === 'main') {
    return (
      <>
        {menu}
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
        {menu}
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
        {menu}
        {isGuest && <GuestSavedRoutes />}
        <TripSearch isGuest={isGuest} />
        {/* Route Results Screen - Issue #69 */}
      </>
    )
  }

  // Admin screens: the main menu, then the admin tabs
  return (
    <>
      {menu}
      <nav className="admin-nav" aria-label="Admin pages">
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

      {screen === 'import' && <ImportData onOpenReview={() => setScreen('review')} />}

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

// One button in the main menu; the current page is marked for screen readers and styled in blue.
function MenuButton({ current, onClick, children }) {
  return (
    <button
      type="button"
      className={current ? 'app-nav-current' : undefined}
      aria-current={current ? 'page' : undefined}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

export default App
