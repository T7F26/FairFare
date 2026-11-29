import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStartingPointAutocomplete } from './useStartingPointAutocomplete.js'

const scarborough = { id: 'fixture:stc', type: 'place', name: 'Scarborough Town Centre' }
const gtaAddress = { id: 'fixture:queen-west', type: 'address', name: '100 Queen Street West' }
const ttcStop = { id: 'fixture:union-stop', type: 'stop', name: 'Union Station' }
const ottawa = { id: 'fixture:ottawa', type: 'place', name: 'Ottawa' }

function mountAutocomplete(searchLocations, validateLocation = vi.fn()) {
  return renderHook(() => useStartingPointAutocomplete({ searchLocations, validateLocation }))
}

function changeInput(result, value) {
  act(() => result.current.setInputValue(value))
}

async function advanceSearch(ms = 400) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('Starting point autocomplete (Issue #61)', () => {
  it.each(['', '   ', '  St '])('keeps short or empty input %j idle without searching', async (input) => {
    const searchLocations = vi.fn()
    const { result } = mountAutocomplete(searchLocations)

    changeInput(result, input)
    await advanceSearch()

    expect(result.current.status).toBe('idle')
    expect(result.current.suggestions).toEqual([])
    expect(searchLocations).not.toHaveBeenCalled()
  })

  it('debounces to the last trimmed query and lets the rider select Scarborough Town Centre', async () => {
    const searchLocations = vi.fn().mockResolvedValue([scarborough])
    const validatedPlace = { ...scarborough, lat: 43.7754, lon: -79.2573 }
    const validateLocation = vi.fn().mockResolvedValue(validatedPlace)
    const { result } = mountAutocomplete(searchLocations, validateLocation)

    changeInput(result, 'Scar')
    await advanceSearch(250)
    changeInput(result, '  Scarborough Town Centre  ')
    expect(result.current.status).toBe('loading')
    await advanceSearch(399)
    expect(searchLocations).not.toHaveBeenCalled()

    await advanceSearch(1)

    expect(searchLocations).toHaveBeenCalledExactlyOnceWith(
      'Scarborough Town Centre', { signal: expect.any(AbortSignal) }
    )
    expect(result.current.status).toBe('results')
    expect(result.current.suggestions).toEqual([scarborough])

    await act(async () => {
      await result.current.selectSuggestion(scarborough)
    })
    expect(result.current.selectedLocation).toEqual(validatedPlace)
    expect(result.current.status).toBe('selected')
  })

  it.each([
    ['a late success', (request) => request.resolve([scarborough])],
    ['a late failure', (request) => request.reject(new Error('Outdated failure'))],
  ])('ignores %s from a search that did not honor cancellation', async (_label, settleOldRequest) => {
    const oldRequest = Promise.withResolvers()
    const searchLocations = vi.fn()
      .mockReturnValueOnce(oldRequest.promise)
      .mockResolvedValueOnce([ttcStop])
    const { result } = mountAutocomplete(searchLocations)

    changeInput(result, 'Scarborough')
    await advanceSearch()
    const oldSignal = searchLocations.mock.calls[0][1].signal

    changeInput(result, 'Union')
    await advanceSearch()
    expect(oldSignal.aborted).toBe(true)
    expect(result.current.suggestions).toEqual([ttcStop])

    await act(async () => {
      settleOldRequest(oldRequest)
    })

    expect(result.current.status).toBe('results')
    expect(result.current.suggestions).toEqual([ttcStop])
  })

  it('returns an empty result for a nonexistent search', async () => {
    const searchLocations = vi.fn().mockResolvedValue([])
    const { result } = mountAutocomplete(searchLocations)

    changeInput(result, 'A nonexistent location')
    await advanceSearch()

    expect(result.current.status).toBe('empty')
    expect(result.current.suggestions).toEqual([])
    expect(result.current.selectedLocation).toBeNull()
  })

  it.each([
    ['network failure', () => Promise.reject(new TypeError('Network unavailable'))],
    ['invalid search payload', () => Promise.resolve({ data: [scarborough] })],
  ])('returns SEARCH_FAILED for %s', async (_label, search) => {
    const { result } = mountAutocomplete(vi.fn(search))

    changeInput(result, 'Scarborough')
    await advanceSearch()

    expect(result.current.status).toBe('error')
    expect(result.current.errorCode).toBe('SEARCH_FAILED')
    expect(result.current.suggestions).toEqual([])
  })

  it('accepts only the validated address and clears it when the rider edits the text', async () => {
    const searchLocations = vi.fn().mockResolvedValue([gtaAddress])
    const validation = Promise.withResolvers()
    const validateLocation = vi.fn().mockReturnValue(validation.promise)
    const validatedAddress = {
      ...gtaAddress,
      name: '100 Queen Street West, Toronto, ON',
      lat: 43.6534,
      lon: -79.3841,
    }
    const { result } = mountAutocomplete(searchLocations, validateLocation)

    changeInput(result, '100 Queen')
    await advanceSearch()
    act(() => {
      result.current.selectSuggestion(gtaAddress)
    })

    expect(result.current.status).toBe('validating')
    expect(result.current.selectedLocation).toBeNull()
    expect(validateLocation).toHaveBeenCalledExactlyOnceWith(
      { id: gtaAddress.id, type: gtaAddress.type }, { signal: expect.any(AbortSignal) }
    )

    await act(async () => {
      validation.resolve(validatedAddress)
    })
    expect(result.current.status).toBe('selected')
    expect(result.current.selectedLocation).toEqual(validatedAddress)
    expect(result.current.inputValue).toBe(validatedAddress.name)
    expect(result.current.suggestions).toEqual([])
    await advanceSearch()
    expect(searchLocations).toHaveBeenCalledTimes(1)

    changeInput(result, '100 Queen Street East')

    expect(result.current.status).toBe('loading')
    expect(result.current.inputValue).toBe('100 Queen Street East')
    expect(result.current.selectedLocation).toBeNull()
    expect(result.current.suggestions).toEqual([])
  })

  it.each([
    ['Ottawa', ottawa, Object.assign(new Error('FairFare only covers the GTA'), { code: 'OUTSIDE_SERVICE_AREA' }), 'OUTSIDE_SERVICE_AREA'],
    ['a removed place', scarborough, Object.assign(new Error('Location not found'), { code: 'LOCATION_NOT_FOUND' }), 'LOCATION_NOT_FOUND'],
    ['a network error', ttcStop, new TypeError('Network unavailable'), 'VALIDATION_FAILED'],
  ])('rejects a failed validation for %s', async (_label, candidate, failure, code) => {
    const searchLocations = vi.fn().mockResolvedValue([candidate])
    const validateLocation = vi.fn().mockRejectedValue(failure)
    const { result } = mountAutocomplete(searchLocations, validateLocation)

    changeInput(result, candidate.name)
    await advanceSearch()
    await act(async () => {
      await result.current.selectSuggestion(candidate)
    })

    expect(result.current.status).toBe('error')
    expect(result.current.errorCode).toBe(code)
    expect(result.current.selectedLocation).toBeNull()
  })

  it('never restores a selection whose validation completed after an input edit', async () => {
    const validation = Promise.withResolvers()
    const validateLocation = vi.fn().mockReturnValue(validation.promise)
    const { result } = mountAutocomplete(vi.fn().mockResolvedValue([ttcStop]), validateLocation)

    changeInput(result, 'Union')
    await advanceSearch()
    act(() => {
      result.current.selectSuggestion(ttcStop)
    })
    const selectionSignal = validateLocation.mock.calls[0][1].signal

    changeInput(result, '')
    await act(async () => {
      validation.resolve({ ...ttcStop, lat: 43.6452, lon: -79.3806 })
    })

    expect(selectionSignal.aborted).toBe(true)
    expect(result.current.status).toBe('idle')
    expect(result.current.inputValue).toBe('')
    expect(result.current.selectedLocation).toBeNull()
  })

  it('cancels a search when the hook is unmounted', async () => {
    const pending = Promise.withResolvers()
    const searchLocations = vi.fn().mockReturnValue(pending.promise)
    const { result, unmount } = mountAutocomplete(searchLocations)

    changeInput(result, 'Union')
    await advanceSearch()
    const signal = searchLocations.mock.calls[0][1].signal
    unmount()
    expect(signal.aborted).toBe(true)
  })
})
