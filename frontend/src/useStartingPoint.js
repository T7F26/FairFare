import { useCallback, useEffect, useRef, useState } from 'react';
import { resolveCurrentLocation } from './currentLocation.js';

// React hook that holds the starting point and fills it from the current location.
export default function useStartingPoint(savedStart, onLocationApplied) {
  const [startingPoint, setStartingPoint] = useState(savedStart);
  const [fromInput, setFromInput] = useState({ key: 0, place: savedStart });
  const pendingLookup = useRef(null);

  const cancelPendingLookup = useCallback(() => {
    pendingLookup.current?.abort();
    pendingLookup.current = null;
  }, []);

  useEffect(() => cancelPendingLookup, [cancelPendingLookup]);

  function selectStartingPoint(place) {
    cancelPendingLookup();
    setStartingPoint(place);
  }

  function applyExternalPlace(place) {
    setStartingPoint(place);
    setFromInput(({ key }) => ({ key: key + 1, place }));
  }

  function restoreSavedStartingPoint(place) {
    cancelPendingLookup();
    applyExternalPlace(place);
  }

  // #221 starts the lookup before requesting browser permission, then awaits resolve(position).
  // #223 can handle the returned status. A cancelled lookup should leave the current field alone.
  function beginCurrentLocationLookup() {
    cancelPendingLookup();
    const controller = new AbortController();
    pendingLookup.current = controller;

    return {
      cancel() {
        if (pendingLookup.current !== controller) return false;
        cancelPendingLookup();
        return true;
      },
      async resolve(position) {
        if (pendingLookup.current !== controller) return 'cancelled';

        const result = await resolveCurrentLocation(position, {
          signal: controller.signal,
        });
        if (pendingLookup.current !== controller) return 'cancelled';

        pendingLookup.current = null;
        if (result.status === 'applied') {
          applyExternalPlace(result.place);
          onLocationApplied?.();
        }
        return result.status;
      },
    };
  }

  return {
    startingPoint,
    fromInputKey: fromInput.key,
    fromInitialPlace: fromInput.place,
    selectStartingPoint,
    restoreSavedStartingPoint,
    beginCurrentLocationLookup,
  };
}
