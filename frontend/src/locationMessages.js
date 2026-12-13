// Messages for "Use my location" (Use Current Location story, task #223).
// They are shown under the From field on Trip Search.

// Permission denied (GeolocationPositionError code 1).
export const LOCATION_BLOCKED_MESSAGE =
  'Location access is off - type your starting point';

// The location was found but is outside the GTA (same text as typing an address outside the GTA).
export const LOCATION_OUTSIDE_GTA_MESSAGE =
  'Location is outside the GTA. FairFare only covers the GTA.';

// Timeout, position unavailable, or no location support in the browser.
export const LOCATION_NOT_FOUND_MESSAGE =
  'Could not find your location - type your starting point';

// Picks the message for the error that navigator.geolocation.getCurrentPosition gives.
export function getLocationErrorMessage(error) {
  return error?.code === 1
    ? LOCATION_BLOCKED_MESSAGE
    : LOCATION_NOT_FOUND_MESSAGE;
}
