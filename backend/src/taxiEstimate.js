"use strict";

// City of Toronto regulated taxicab tariff, Toronto Municipal Code Chapter 546,
// Appendix A "Taxicab Tariff and Charges":
// https://www.toronto.ca/legdocs/municode/toronto-code-546.pdf
const TAXI_TARIFF = {
  initialCharge: 3.25, // first 0.143 km or part thereof
  initialDistanceKm: 0.143,
  stepCharge: 0.25, // each additional 0.143 km or part thereof
  stepDistanceKm: 0.143,
  fuelSurcharge: 1.0, // per trip
};

// Roads are longer than a straight line, so the range uses two road factors.
const LOW_ROAD_FACTOR = 1.2;
const HIGH_ROAD_FACTOR = 1.5;
const EARTH_RADIUS_KM = 6371;

// Degrees to radians, for the distance formula.
function toRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

// Straight-line (haversine) distance in km between two points.
function straightLineKm(startLat, startLon, endLat, endLon) {
  const dLat = toRadians(endLat - startLat);
  const dLon = toRadians(endLon - startLon);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(startLat)) *
      Math.cos(toRadians(endLat)) *
      Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

// Regulated metered fare for a road distance, without waiting time.
function meteredFare(distanceKm) {
  const extraKm = Math.max(0, distanceKm - TAXI_TARIFF.initialDistanceKm);
  // Small tolerance so floating point does not add an extra step.
  const steps = Math.ceil(extraKm / TAXI_TARIFF.stepDistanceKm - 1e-9);
  return (
    TAXI_TARIFF.initialCharge +
    steps * TAXI_TARIFF.stepCharge +
    TAXI_TARIFF.fuelSurcharge
  );
}

// Taxi estimate as a price range (rounded to whole dollars) for a trip.
function estimateTaxiFare(startLat, startLon, endLat, endLon) {
  const distanceKm = straightLineKm(startLat, startLon, endLat, endLon);
  return {
    low: Math.round(meteredFare(distanceKm * LOW_ROAD_FACTOR)),
    high: Math.round(meteredFare(distanceKm * HIGH_ROAD_FACTOR)),
    distance_km: Math.round(distanceKm * 10) / 10,
  };
}

module.exports = {
  HIGH_ROAD_FACTOR,
  LOW_ROAD_FACTOR,
  TAXI_TARIFF,
  estimateTaxiFare,
  meteredFare,
  straightLineKm,
};
