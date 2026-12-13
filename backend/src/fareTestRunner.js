"use strict";

const pool = require("./db");
const { attachRouteFares, compareRoutesByLowestFare } = require("./routeFare");

// The next Monday-to-Friday date after the given day, so fare tests always use weekday service.
function nextWeekday(now = new Date()) {
  const date = new Date(now);
  date.setDate(date.getDate() + 1);

  while (date.getDay() === 0 || date.getDay() === 6) {
    date.setDate(date.getDate() + 1);
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

// Turns the stored payment method number into the name the fare calculation uses.
function paymentMethodName(value) {
  if (Number(value) === 0) return "cash";
  if (Number(value) === 1) return "presto";
  throw new Error("Invalid payment method");
}

// Runs one saved fare test: finds the routes, takes the cheapest fare and records Pass or Fail.
async function runFareTest(testId) {
  const saved = await pool.query(
    `SELECT ft.*, s1.stop_lat AS start_lat, s1.stop_lon AS start_lon,
            s2.stop_lat AS end_lat, s2.stop_lon AS end_lon
       FROM fare_test ft
       JOIN stops s1 ON s1.stop_id = ft.origin_stop_id
       JOIN stops s2 ON s2.stop_id = ft.destination_stop_id
      WHERE ft.test_id = $1`,
    [testId],
  );

  if (saved.rows.length === 0) return null;

  const trip = saved.rows[0];

  const routes = await pool.query(
    // false = skip routes with two transfers (almost never the cheapest), so Run all stays under 30 seconds.
    "SELECT * FROM find_routes($1, $2, $3, $4, $5, $6, false)",
    [
      trip.start_lat,
      trip.start_lon,
      trip.end_lat,
      trip.end_lon,
      "08:00:00",
      nextWeekday(),
    ],
  );

  const priced = await attachRouteFares(routes.rows, {
    categoryId: trip.category_id,
    paymentMethod: paymentMethodName(trip.payment_method),
  });

  const valid = priced
    .filter(
      (route) =>
        route.total_fare !== null &&
        route.total_fare !== undefined &&
        Number.isFinite(Number(route.total_fare)) &&
        Number(route.total_fare) >= 0,
    )
    .map((route) => ({
      ...route,
      total_fare: Number(route.total_fare),
    }));

  valid.sort(compareRoutesByLowestFare);

  const calculatedFare = valid.length ? valid[0].total_fare : null;
  const officialFare = Number(trip.official_fare);

  if (!Number.isFinite(officialFare)) {
    throw new Error("Invalid official fare");
  }

  const result =
    calculatedFare === null
      ? "No routes found"
      : Math.round(calculatedFare * 100) === Math.round(officialFare * 100)
        ? "Pass"
        : "Fail";

  const updated = await pool.query(
    `UPDATE fare_test
        SET calculated_fare = $1,
            result = $2,
            tested_at = NOW()
      WHERE test_id = $3
      RETURNING *`,
    [calculatedFare, result, testId],
  );

  return {
    ...updated.rows[0],
    difference:
      calculatedFare === null
        ? null
        : (Math.round(calculatedFare * 100) - Math.round(officialFare * 100)) /
          100,
  };
}

module.exports = {
  nextWeekday,
  paymentMethodName,
  runFareTest,
};
