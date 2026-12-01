import { useState } from 'react'
import ImportData from './ImportData.jsx'
import ReviewUpdates from './ReviewUpdates.jsx'
import RiderCategories from './RiderCategories.jsx'
import TripSearch from './TripSearch.jsx'

function App() {
  // Riders see Trip Search first. Admin screens are behind the Admin button.
  const [view, setView] = useState('rider')
  const [screen, setScreen] = useState('import')

  if (view === 'rider') {
    return (
      <>
        <nav className="admin-nav">
          <button type="button" onClick={() => setView('admin')}>
            Admin
          </button>
        </nav>
        <TripSearch />
      </>
    )
  }

  return (
    <>
      <nav className="admin-nav">
        <button type="button" onClick={() => setView('rider')}>
          Trip Search
        </button>
        <button type="button" onClick={() => setScreen('import')} disabled={screen === 'import'}>
          Import Data
        </button>
        <button type="button" onClick={() => setScreen('review')} disabled={screen === 'review'}>
          Review Updates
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
      {screen === 'review' && <ReviewUpdates onBackToImport={() => setScreen('import')} />}
      {screen === 'categories' && <RiderCategories />}
    </>
  )
}

export default App
