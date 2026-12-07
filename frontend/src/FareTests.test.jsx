import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import FareTests from './FareTests.jsx'
import { getOfficialFareMessage } from './fareTestForm.js'

// Unit tests for Enter Test Trip (task #112), with the form messages and fallback values from #111.

const fetchMock = vi.fn()

const STOPS = {
  union: { stop_id: 'UN', stop_name: 'Union Station' },
  stc: { stop_id: 'STC', stop_name: 'Scarborough Town Centre' },
}

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockImplementation(async (url, options = {}) => {
    if (url.includes('/api/rider-categories')) {
      // Adult is not first, so the test shows Adult is chosen on purpose.
      return Response.json([
        { category_id: 2, category_name: 'Youth' },
        { category_id: 1, category_name: 'Adult' },
        { category_id: 5, category_name: 'Senior' },
      ])
    }
    if (url.includes('/api/fare-tests') && options.method === 'POST') {
      return Response.json({ test_id: 1 }, { status: 201 })
    }
    if (url.includes('/api/fare-tests')) return Response.json([])
    if (url.includes('/api/stops/search')) {
      if (url.includes('Scar')) return Response.json([STOPS.stc])
      if (url.includes('Union')) return Response.json([STOPS.union])
      return Response.json([])
    }
    return Response.json([])
  })
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

// Labels work with the current form and with the prototype labels (From, To, Category, Payment, Add test trip).
const START = /^(start|from)$/i
const DESTINATION = /^(destination|to)$/i
const CATEGORY = /category/i
const PAYMENT = /payment/i
const OFFICIAL_FARE = /official fare/i
const SAVE = /^(save|add test trip)$/i

async function chooseStop(label, typed, stopName) {
  fireEvent.change(screen.getByLabelText(label), { target: { value: typed } })
  fireEvent.click(await screen.findByText(new RegExp(stopName)))
}

async function fillTrip(officialFare) {
  render(<FareTests />)
  await waitFor(() => expect(screen.getByLabelText(CATEGORY)).toHaveValue('1'))
  await chooseStop(START, 'Scar', 'Scarborough Town Centre')
  await chooseStop(DESTINATION, 'Union', 'Union Station')
  fireEvent.change(screen.getByLabelText(OFFICIAL_FARE), { target: { value: officialFare } })
  fireEvent.click(screen.getByRole('button', { name: SAVE }))
}

const postCalls = () =>
  fetchMock.mock.calls.filter(([, options]) => options && options.method === 'POST')

describe('Enter Test Trip - unit tests (#112)', () => {
  it('saves a complete test trip', async () => {
    await fillTrip('3.30')

    expect(await screen.findByText('Test trip saved.')).toBeInTheDocument()
    expect(postCalls()).toHaveLength(1)
    expect(JSON.parse(postCalls()[0][1].body)).toEqual({
      origin_stop_id: 'STC',
      destination_stop_id: 'UN',
      category_id: 1,
      payment_method: 1,
      official_fare: 3.3,
    })
  })

  it('shows "Enter the official fare" when the official fare is empty', async () => {
    await fillTrip('')

    expect(await screen.findByText('Enter the official fare')).toBeInTheDocument()
    expect(screen.getByLabelText(OFFICIAL_FARE)).toHaveAttribute('aria-invalid', 'true')
    expect(postCalls()).toHaveLength(0)
  })

  it('shows "Enter a fare in dollars and cents" when the official fare has letters', async () => {
    await fillTrip('abc')

    expect(await screen.findByText('Enter a fare in dollars and cents')).toBeInTheDocument()
    expect(postCalls()).toHaveLength(0)
  })
})

describe('Enter Test Trip - fallback values (#111)', () => {
  it('starts with Adult and PRESTO chosen', async () => {
    render(<FareTests />)

    await waitFor(() => expect(screen.getByLabelText(CATEGORY)).toHaveValue('1'))
    expect(screen.getByLabelText(CATEGORY)).toHaveDisplayValue('Adult')
    expect(screen.getByLabelText(PAYMENT)).toHaveDisplayValue('PRESTO')
  })

  it('accepts dollars-and-cents amounts and rejects everything else', () => {
    expect(getOfficialFareMessage('3.30')).toBe('')
    expect(getOfficialFareMessage('$2.25')).toBe('')
    expect(getOfficialFareMessage('5')).toBe('')
    expect(getOfficialFareMessage('   ')).toBe('Enter the official fare')
    expect(getOfficialFareMessage('3.3a')).toBe('Enter a fare in dollars and cents')
    expect(getOfficialFareMessage('3.333')).toBe('Enter a fare in dollars and cents')
    expect(getOfficialFareMessage('-2')).toBe('Enter a fare in dollars and cents')
  })
})
