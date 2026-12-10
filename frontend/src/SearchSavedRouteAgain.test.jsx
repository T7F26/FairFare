
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import SavedRoutes from './SavedRoutes.jsx'

// Issue #321: Verify Search again passes the correct saved route.

const savedRoutes = [
  {
    journey_id: 1,
    start_name: 'Scarborough Centre',
    start_lat: '43.7754',
    start_lon: '-79.2580',
    end_name: 'Union Station',
    end_lat: '43.6452',
    end_lon: '-79.3806',
    added_at: '2026-12-09',
  },
  {
    journey_id: 2,
    start_name: 'Finch Station',
    start_lat: '43.7800',
    start_lon: '-79.4150',
    end_name: 'Yorkdale',
    end_lat: '43.7250',
    end_lon: '-79.4470',
    added_at: '2026-12-09',
  },
]

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockResolvedValue(Response.json(savedRoutes))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Search Saved Route Again - Issue #321', () => {
  it('calls onSearchAgain with the selected saved route', async () => {
    const user = userEvent.setup()
    const onSearchAgain = vi.fn()

    render(
      <SavedRoutes
        authToken="test-token"
        onSearchAgain={onSearchAgain}
      />
    )

    const buttons = await screen.findAllByRole('button', {
      name: 'Search again',
    })

    expect(buttons).toHaveLength(2)

    // Select the second saved route.
    await user.click(buttons[1])

    expect(onSearchAgain).toHaveBeenCalledTimes(1)
    expect(onSearchAgain).toHaveBeenCalledWith(savedRoutes[1])

    // Confirm the correct route, not the first one.
    expect(onSearchAgain).not.toHaveBeenCalledWith(savedRoutes[0])
  })

  it('does not call onSearchAgain before a button is clicked', async () => {
    const onSearchAgain = vi.fn()

    render(
      <SavedRoutes
        authToken="test-token"
        onSearchAgain={onSearchAgain}
      />
    )

    await screen.findAllByRole('button', {
      name: 'Search again',
    })

    expect(onSearchAgain).not.toHaveBeenCalled()
  })
})
