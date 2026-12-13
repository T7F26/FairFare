"use strict";

const pool = require("./db");
const MAX_STOP_SEQUENCE = 2147483647;

// A stop_sequence from the query string, or null when it is not a valid number.
function parseStopSequence(value) {
  if (!/^\d+$/.test(value)) return null;
  const sequence = Number(value);
  return sequence <= MAX_STOP_SEQUENCE ? sequence : null;
}

// Reads the "legs" query value (trip:from:to:seq:seq, up to 3 legs) into objects, or null when invalid.
function parseRoutePathLegs(value) {
  if (typeof value !== "string" || value.length > 11000) return null;
  const specifications = value.split(",");
  if (specifications.length > 3) return null;

  const legs = [];
  for (const specification of specifications) {
    const parts = specification.split(":");
    if (parts.length !== 3 && parts.length !== 5) return null;

    // Split first, so encoded delimiters in stored GTFS IDs stay part of the ID.
    let ids;
    try {
      ids = parts.slice(0, 3).map(decodeURIComponent);
    } catch {
      return null;
    }
    if (
      ids.some(
        (id) =>
          !id.trim() ||
          [...id].length > 100 ||
          /[\u0000-\u001f\u007f]/.test(id),
      )
    ) {
      return null;
    }

    const [trip_id, from_stop_id, to_stop_id] = ids;
    const from_sequence =
      parts.length === 5 ? parseStopSequence(parts[3]) : null;
    const to_sequence = parts.length === 5 ? parseStopSequence(parts[4]) : null;
    if (
      parts.length === 5 &&
      (from_sequence === null ||
        to_sequence === null ||
        from_sequence >= to_sequence)
    ) {
      return null;
    }
    legs.push({
      trip_id,
      from_stop_id,
      to_stop_id,
      from_sequence,
      to_sequence,
    });
  }
  return legs;
}

// Returns the stop coordinates along each requested leg, for drawing the route on the map.
async function getRoutePath(legs) {
  const { rows } = await pool.query(
    `WITH requested AS (
       SELECT ordinal::integer AS leg_index,
              leg->>'trip_id' AS trip_id,
              leg->>'from_stop_id' AS from_stop_id,
              leg->>'to_stop_id' AS to_stop_id,
              (leg->>'from_sequence')::integer AS from_sequence,
              (leg->>'to_sequence')::integer AS to_sequence
       FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS request(leg, ordinal)
     ), bounds AS (
       SELECT requested.leg_index, requested.trip_id, ride.from_sequence, ride.to_sequence
       FROM requested
       CROSS JOIN LATERAL (
         SELECT boarding.stop_sequence AS from_sequence, alighting.stop_sequence AS to_sequence
         FROM stop_times boarding
         JOIN stop_times alighting ON alighting.trip_id = boarding.trip_id
           AND alighting.stop_sequence > boarding.stop_sequence
           AND alighting.stop_id = requested.to_stop_id
           AND (requested.to_sequence IS NULL OR alighting.stop_sequence = requested.to_sequence)
         WHERE boarding.trip_id = requested.trip_id
           AND boarding.stop_id = requested.from_stop_id
           AND (requested.from_sequence IS NULL OR boarding.stop_sequence = requested.from_sequence)
         ORDER BY boarding.stop_sequence, alighting.stop_sequence
         LIMIT 1
       ) ride
     )
     SELECT bounds.leg_index, times.stop_sequence, times.stop_id,
            stops.stop_name, stops.stop_lat, stops.stop_lon
     FROM bounds
     JOIN stop_times times ON times.trip_id = bounds.trip_id
       AND times.stop_sequence BETWEEN bounds.from_sequence AND bounds.to_sequence
     LEFT JOIN stops ON stops.stop_id = times.stop_id
     ORDER BY bounds.leg_index, times.stop_sequence`,
    [JSON.stringify(legs)],
  );

  const paths = legs.map(({ trip_id, from_stop_id, to_stop_id }) => ({
    trip_id,
    from_stop_id,
    to_stop_id,
    stops: [],
  }));
  for (const {
    leg_index,
    stop_sequence,
    stop_id,
    stop_name,
    stop_lat,
    stop_lon,
  } of rows) {
    // PostgreSQL numeric columns arrive as strings. A missing coordinate is not zero.
    const latitude = stop_lat === null ? NaN : Number(stop_lat);
    const longitude = stop_lon === null ? NaN : Number(stop_lon);
    if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) return null;

    paths[leg_index - 1].stops.push({
      stop_id,
      stop_sequence,
      stop_name,
      stop_lat: latitude,
      stop_lon: longitude,
    });
  }

  return paths.every(({ stops }) => stops.length >= 2) ? paths : null;
}

module.exports = { parseRoutePathLegs, getRoutePath };
