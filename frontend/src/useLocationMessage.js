// Keeps the "Use my location" message for Trip Search (Use Current Location story, task #223).
// The "Use my location" button (#221) and the location lookup (#222) call these:
//   showError(error)  - in getCurrentPosition's error callback
//   showOutsideGTA()  - when isPointInGTA says the location is outside the GTA
//   showNotFound()    - when no position or address comes back
//   clear()           - when the location fills From, or the rider picks a place
import { useCallback, useState } from 'react';
import {
  LOCATION_NOT_FOUND_MESSAGE,
  LOCATION_OUTSIDE_GTA_MESSAGE,
  getLocationErrorMessage,
} from './locationMessages.js';

// React hook for the message shown under "Use my location".
export default function useLocationMessage() {
  const [message, setMessage] = useState('');

  const showError = useCallback(
    (error) => setMessage(getLocationErrorMessage(error)),
    [],
  );
  const showOutsideGTA = useCallback(
    () => setMessage(LOCATION_OUTSIDE_GTA_MESSAGE),
    [],
  );
  const showNotFound = useCallback(
    () => setMessage(LOCATION_NOT_FOUND_MESSAGE),
    [],
  );
  const clear = useCallback(() => setMessage(''), []);

  return { message, showError, showOutsideGTA, showNotFound, clear };
}
