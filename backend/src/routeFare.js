"use strict";

const pool = require("./db");

async function attachRouteFares(routes) {
  const fareResult = await pool.query(
    "SELECT fare_id, price, agency_id FROM fares ORDER BY price ASC"
  );

  const agencyPriceMap = new Map();
  for (const row of fareResult.rows) {
    if (!agencyPriceMap.has(row.agency_id)) {
      agencyPriceMap.set(row.agency_id, Number(row.price));
    }
  }

  return routes.map((route) => {
    const leg1Fare = agencyPriceMap.get(route.agency_1) ?? 0;
    const hasLeg2 = Boolean(route.agency_2);
    const leg2Fare = hasLeg2 ? (agencyPriceMap.get(route.agency_2) ?? 0) : 0;

    const isCrossAgency =
      hasLeg2 && route.agency_1 && route.agency_2 && route.agency_1 !== route.agency_2;
    const involvesGoOrPresto =
      route.agency_1 === "gotransit" || route.agency_2 === "gotransit";

    let transferDiscount = 0;
    if (isCrossAgency && involvesGoOrPresto) {
      transferDiscount = Math.min(leg1Fare, leg2Fare);
    }

    const totalFare = Number(Math.max(0, leg1Fare + leg2Fare - transferDiscount).toFixed(2));

    return {
      ...route,
      total_fare: totalFare,
    };
  });
}

module.exports = { attachRouteFares };
