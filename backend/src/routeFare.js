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
  if (!rows || rows.length === 0) return null;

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

function applyDiscount(price, discountPercentage) {
  if (!discountPercentage) return price;
  const discounted = price * (1 - discountPercentage / 100);
  return Math.max(0, Math.round(discounted * 100) / 100);
}

async function loadCategoryDiscounts(categoryId) {
  const discounts = new Map();
  if (categoryId === null || categoryId === undefined) return discounts;

  const result = await pool.query(
    "SELECT agency_id, discount_percentage FROM agency_discounts WHERE category_id = $1",
    [categoryId]
  );
  for (const row of result.rows) {
    const pct = Number(row.discount_percentage);
    if (Number.isFinite(pct)) {
      discounts.set(String(row.agency_id || "").toLowerCase(), pct);
    }
  }
  return discounts;
}

async function attachRouteFares(routes, options = {}) {
  if (!routes || routes.length === 0) return [];
  const categoryDiscounts = await loadCategoryDiscounts(options.categoryId);
  const agencyIds = new Set();
  for (const route of routes) {
    if (route.agency_1) agencyIds.add(String(route.agency_1).toLowerCase());
    if (route.agency_2) agencyIds.add(String(route.agency_2).toLowerCase());
  }
  if (agencyIds.size === 0) {
    return routes.map((r) => ({ ...r, fare_breakdown: [], total_fare: null }));
  }

  const fareResult = await pool.query(
    'SELECT fare_id, price, payment_method, agency_id FROM fares WHERE LOWER(agency_id) = ANY($1) ORDER BY fare_id ASC',
    [Array.from(agencyIds)]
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
      agencyPriceMap.set(agencyId, applyDiscount(fare, categoryDiscounts.get(agencyId)));
    }
  }

  return routes.map((route) => {
    const agency1 = route.agency_1 ? String(route.agency_1).toLowerCase() : null;
    const agency2 = route.agency_2 ? String(route.agency_2).toLowerCase() : null;
    
    const leg1Fare = agency1 ? agencyPriceMap.get(agency1) : undefined;
    const leg2Fare = agency2 ? agencyPriceMap.get(agency2) : undefined; // FIXED typo

    // FIXED: If either leg has no fare, the whole route total is null
    if (leg1Fare === undefined || (agency2 && leg2Fare === undefined)) {
      return {
        ...route,
        fare_breakdown: [],
        total_fare: null,
      };
    }

    const breakdown = [];
    let total = 0;

    breakdown.push({ agency_id: agency1, amount: Number(leg1Fare.toFixed(2)), type: 'agency' });
    total += leg1Fare;

    if (agency2 && leg2Fare !== undefined) {
      if (agency1 === agency2) {
        // Same agency, no extra charge for the transfer
        breakdown.push({ agency_id: agency2, amount: 0, type: 'agency' });
      } else if (ONE_FARE_AGENCIES.has(agency1) && ONE_FARE_AGENCIES.has(agency2)) {
        breakdown.push({ agency_id: agency2, amount: Number(leg2Fare.toFixed(2)), type: 'agency' });
        
        // FIXED: Charge first agency's fare, unless GO Transit is involved.
        let oneFareTotal = leg1Fare;
        if (agency1 === "gotransit") {
          oneFareTotal = leg1Fare;
        } else if (agency2 === "gotransit") {
          oneFareTotal = leg2Fare;
        }

        const sumFare = leg1Fare + leg2Fare;
        const discount = sumFare - oneFareTotal;

        if (discount > 0.001) {
          breakdown.push({
            description: 'One Fare Transfer Discount',
            amount: Number(-discount.toFixed(2)),
            type: 'discount',
          });
        }
        total = oneFareTotal;
      } else {
        breakdown.push({ agency_id: agency2, amount: Number(leg2Fare.toFixed(2)), type: 'agency' });
        total += leg2Fare;
      }
    }

    return {
      ...route,
      fare_breakdown: breakdown,
      total_fare: Number(Math.max(0, total).toFixed(2)),
    };
  });
}

module.exports = { attachRouteFares, applyDiscount };