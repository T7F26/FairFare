"use strict";

const pool = require("./db");

const ONE_FARE_AGENCIES = new Set([
  "ttc",
  "miway",
  "yrt",
  "brampton_transit",
  "durham_region_transit",
  "gotransit",
]);

function pickAdultPrestoFare(rows) {
  if (!rows || rows.length === 0) {
    return null;
  }

  const nonAdultPattern = /(youth|student|senior|child)/i;
  const adultRows = rows.filter(
    (row) =>
      /adult/i.test(String(row.fare_id || "")) ||
      (!nonAdultPattern.test(String(row.fare_id || "")) && rows.length === 1)
  );

  const candidates = adultRows.length > 0 ? adultRows : rows;

  const prestoCandidate = candidates.find(
    (row) =>
      /presto/i.test(String(row.fare_id || "")) ||
      Number(row.payment_method) === 0
  );

  const chosen = prestoCandidate || candidates[0];
  const price = Number(chosen.price);
  return Number.isFinite(price) ? price : null;
}

async function attachRouteFares(routes) {
  const fareResult = await pool.query(
    "SELECT fare_id, price, payment_method, agency_id FROM fares ORDER BY fare_id ASC"
  );

  const rowsByAgency = new Map();
  for (const row of fareResult.rows) {
    const key = String(row.agency_id || "").toLowerCase();
    if (!rowsByAgency.has(key)) {
      rowsByAgency.set(key, []);
    }
    rowsByAgency.get(key).push(row);
  }

  const agencyPriceMap = new Map();
  for (const [agencyId, rows] of rowsByAgency.entries()) {
    const fare = pickAdultPrestoFare(rows);
    if (fare !== null) {
      agencyPriceMap.set(agencyId, fare);
    }
  }

  return routes.map((route) => {
    const agency1 = route.agency_1 ? String(route.agency_1).toLowerCase() : null;
    const agency2 = route.agency_2 ? String(route.agency_2).toLowerCase() : null;
    const hasLeg2 = Boolean(agency2);

    const leg1Fare = agency1 ? agencyPriceMap.get(agency1) : undefined;
    if (leg1Fare === undefined) {
      return {
        ...route,
        total_fare: null,
      };
    }

    if (!hasLeg2) {
      return {
        ...route,
        total_fare: Number(leg1Fare.toFixed(2)),
      };
    }

    const leg2Fare = agencyPriceMap.get(agency2);
    if (leg2Fare === undefined) {
      return {
        ...route,
        total_fare: null,
      };
    }

    if (agency1 === agency2) {
      return {
        ...route,
        total_fare: Number(leg1Fare.toFixed(2)),
      };
    }

    if (ONE_FARE_AGENCIES.has(agency1) && ONE_FARE_AGENCIES.has(agency2)) {
      let oneFareTotal = leg1Fare;
      if (agency1 === "gotransit") {
        oneFareTotal = leg1Fare;
      } else if (agency2 === "gotransit") {
        oneFareTotal = leg2Fare;
      }

      return {
        ...route,
        total_fare: Number(Math.max(0, oneFareTotal).toFixed(2)),
      };
    }

    const totalFare = Number(Math.max(0, leg1Fare + leg2Fare).toFixed(2));

    return {
      ...route,
      total_fare: totalFare,
    };
  });
}

module.exports = { attachRouteFares };