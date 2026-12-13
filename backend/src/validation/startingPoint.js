"use strict";

const locationTypes = new Set(["address", "place", "stop"]);

// Builds a location error with a code and HTTP status.
function locationError(code, message, statusCode) {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  return error;
}

/**
 * Resolve a selected provider or transit stop ID before checking trip coverage.
 * resolveLocation({ id, type }, { signal }) returns null for an unknown ID or
 * its canonical { id, type, name, lat, lon } with numeric WGS84 coordinates.
 * isWithinServiceArea(location, { signal }) returns a boolean from trusted
 * data for the six supported transit agencies. A true result means at least
 * one of those agencies serves this location. Unknown coverage must not
 * be reported as false. Provider errors propagate for the caller to handle.
 */
async function validateStartingPoint(
  selection,
  { resolveLocation, isWithinServiceArea },
  { signal } = {},
) {
  const { id, type } = selection ?? {};
  if (typeof id !== "string" || !id.trim() || !locationTypes.has(type)) {
    throw locationError("LOCATION_NOT_FOUND", "Location not found", 404);
  }

  signal?.throwIfAborted();
  const resolved = await resolveLocation({ id, type }, { signal });
  signal?.throwIfAborted();
  if (resolved === null) {
    throw locationError("LOCATION_NOT_FOUND", "Location not found", 404);
  }

  const { name, lat, lon } = resolved ?? {};
  if (
    resolved?.id !== id ||
    resolved?.type !== type ||
    typeof name !== "string" ||
    !name.trim() ||
    !Number.isFinite(lat) ||
    Math.abs(lat) > 90 ||
    !Number.isFinite(lon) ||
    Math.abs(lon) > 180
  ) {
    throw new TypeError("The location resolver returned an invalid location");
  }

  // Only the trusted resolver supplies the coordinates used for coverage.
  const location = { id, type, name, lat, lon };
  const covered = await isWithinServiceArea(location, { signal });
  signal?.throwIfAborted();
  if (covered === false) {
    throw locationError(
      "OUTSIDE_SERVICE_AREA",
      "FairFare only covers the GTA",
      400,
    );
  }
  if (covered !== true) {
    throw new TypeError("Service-area coverage could not be determined");
  }

  return location;
}

module.exports = { validateStartingPoint };
