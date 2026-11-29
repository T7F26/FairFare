import { useEffect, useRef, useState } from 'react'

const initialState = {
  inputValue: '',
  suggestions: [],
  selectedLocation: null,
  status: 'idle',
  errorCode: null,
}

const selectionErrors = new Set(['LOCATION_NOT_FOUND', 'OUTSIDE_SERVICE_AREA'])
const locationTypes = new Set(['address', 'place', 'stop'])

function isLocationSuggestion(location) {
  return typeof location?.id === 'string' && Boolean(location.id.trim()) &&
    locationTypes.has(location.type) &&
    typeof location.name === 'string' && Boolean(location.name.trim())
}

function cancelRequest(pending) {
  const request = pending.current
  if (!request) return

  pending.current = null
  clearTimeout(request.timer)
  request.controller.abort()
}

/**
 * searchLocations(query, { signal }) returns suggestions with id, type and name.
 * validateLocation({ id, type }, { signal }) returns the canonical name and
 * numeric lat/lon with the same id and type, or rejects with a validation code.
 * The Trip Search field can render status and pass errorCode to its error UI.
 */
export function useStartingPointAutocomplete({ searchLocations, validateLocation, debounceMs = 400 }) {
  const [state, setState] = useState(initialState)
  const pending = useRef(null)

  useEffect(() => () => cancelRequest(pending), [])

  function setInputValue(inputValue) {
    cancelRequest(pending)
    const query = inputValue.trim()

    if (query.length < 3) {
      setState({ ...initialState, inputValue })
      return
    }

    setState({ ...initialState, inputValue, status: 'loading' })
    const controller = new AbortController()
    const { signal } = controller
    const timer = setTimeout(async () => {
      try {
        const suggestions = await searchLocations(query, { signal })
        if (signal.aborted) return
        if (!Array.isArray(suggestions) || !suggestions.every(isLocationSuggestion)) {
          throw new Error('Invalid search response')
        }

        setState({ ...initialState, inputValue, suggestions, status: suggestions.length ? 'results' : 'empty' })
      } catch {
        if (!signal.aborted) {
          setState({ ...initialState, inputValue, status: 'error', errorCode: 'SEARCH_FAILED' })
        }
      } finally {
        if (!signal.aborted) pending.current = null
      }
    }, debounceMs)
    pending.current = { controller, timer }
  }

  async function selectSuggestion({ id, type }) {
    cancelRequest(pending)
    const controller = new AbortController()
    const { signal } = controller
    pending.current = { controller }
    setState((current) => ({ ...current, selectedLocation: null, status: 'validating', errorCode: null }))

    try {
      const location = await validateLocation({ id, type }, { signal })
      if (signal.aborted) return

      if (
        !isLocationSuggestion(location) || location.id !== id || location.type !== type ||
        !Number.isFinite(location.lat) || Math.abs(location.lat) > 90 ||
        !Number.isFinite(location.lon) || Math.abs(location.lon) > 180
      ) {
        throw new Error('Invalid starting point response')
      }

      setState({ ...initialState, inputValue: location.name, selectedLocation: location, status: 'selected' })
    } catch (error) {
      if (!signal.aborted) {
        const errorCode = selectionErrors.has(error?.code) ? error.code : 'VALIDATION_FAILED'
        setState((current) => ({ ...current, status: 'error', errorCode }))
      }
    } finally {
      if (!signal.aborted) pending.current = null
    }
  }

  return { ...state, setInputValue, selectSuggestion }
}
