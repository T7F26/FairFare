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

const CENTS_PER_DOLLAR = 100;
const PERCENT = 100;
const MINUTES_PER_HOUR = 60;
const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;
// One Fare transfer windows: 3 hours when the trip starts on GO, 2 hours otherwise.
const GO_TRANSFER_WINDOW_MINUTES = 180;
const TRANSFER_WINDOW_MINUTES = 120;
// Differences below this are rounding noise, not a real discount.
const MIN_DISCOUNT_DOLLARS = 0.001;

// Picks the adult PRESTO price from an agency's fare rows.
// Prefers rows named "adult", then a PRESTO row (payment_method 0), then the first row.
function pickAdultPrestoFare(rows) {
  if (!rows || rows.length === 0) return null;

  const nonAdultPattern = /(youth|student|senior|child)/i;
  const adultRows = rows.filter(
    (row) =>
      /adult/i.test(String(row.fare_id || "")) ||
      (!nonAdultPattern.test(String(row.fare_id || "")) && rows.length === 1),
  );

  const candidates = adultRows.length > 0 ? adultRows : rows;
  const prestoCandidate = candidates.find(
    (row) =>
      /presto/i.test(String(row.fare_id || "")) ||
      Number(row.payment_method) === 0,
  );

  const chosen = prestoCandidate || candidates[0];
  const price = Number(chosen.price);
  return Number.isFinite(price) ? price : null;
}

// Turns a GTFS route_type number into the vehicle name shown to riders.
function getVehicleType(routeType) {
  switch (Number(routeType)) {
    case 0:
      return "Streetcar";
    case 1:
      return "Subway train";
    case 2:
      return "Train";
    case 3:
      return "Bus";
    default:
      return "Unknown";
  }
}

// Takes a percentage discount off a price, rounded to the cent and never below 0.
function applyDiscount(price, discountPercentage) {
  if (!discountPercentage) return price;
  const discounted = price * (1 - discountPercentage / PERCENT);
  return Math.max(0, toCents(discounted));
}

// The chosen rider category's discount for each agency, plus the category's name
// (used to label the discount line, for example "Senior discount").
async function loadCategoryDiscounts(categoryId) {
  const discounts = new Map();
  if (categoryId === null || categoryId === undefined)
    return { discounts, categoryName: null };

  const result = await pool.query(
    `SELECT d.agency_id, d.discount_percentage, c.category_name
     FROM agency_discounts d
     JOIN rider_categories c ON c.category_id = d.category_id
     WHERE d.category_id = $1`,
    [categoryId],
  );
  let categoryName = null;
  for (const row of result.rows) {
    const pct = Number(row.discount_percentage);
    if (Number.isFinite(pct)) {
      discounts.set(String(row.agency_id || "").toLowerCase(), pct);
    }
    if (row.category_name) categoryName = row.category_name;
  }
  return { discounts, categoryName };
}

// Minutes from time1 to time2 ("HH:MM" or "HH:MM:SS"); 0 when either is missing.
function calculateMinutesBetween(time1, time2) {
  if (!time1 || !time2) return 0;
  const [h1, m1] = time1.split(":").map(Number);
  const [h2, m2] = time2.split(":").map(Number);
  return h2 * MINUTES_PER_HOUR + m2 - (h1 * MINUTES_PER_HOUR + m1);
}

// "HH:MM[:SS]" to minutes after midnight, or null when the text is not a time.
function parseTimeToMinutes(timeStr) {
  if (typeof timeStr !== "string" || !timeStr.trim()) return null;
  const parts = timeStr.trim().split(":").map(Number);
  if (parts.length < 2 || parts.some((n) => !Number.isFinite(n))) return null;
  const [hours, minutes] = parts;
  return hours * MINUTES_PER_HOUR + minutes;
}

// Travel time from the first departure to the last arrival, in minutes.
// A trip that ends after midnight wraps around to the next day.
function calculateTripTravelTimeMinutes(route) {
  const departMinutes = parseTimeToMinutes(route?.depart_1);
  const arrivalStr = route?.arrive_2 || route?.arrive_1;
  const arriveMinutes = parseTimeToMinutes(arrivalStr);

  if (departMinutes === null || arriveMinutes === null) return null;

  let diff = arriveMinutes - departMinutes;
  if (diff < 0) {
    diff += MINUTES_PER_DAY;
  }
  return diff;
}

// Rounds a dollar amount to the nearest cent (4.255 -> 4.26).
const toCents = (amount) =>
  Math.round(amount * CENTS_PER_DOLLAR) / CENTS_PER_DOLLAR;

// A fare in whole cents so fares can be compared without decimal errors; null when invalid.
function fareToCentsInt(totalFare) {
  if (totalFare === null || totalFare === undefined || totalFare === "")
    return null;
  const num = Number(totalFare);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * CENTS_PER_DOLLAR);
}

// Marks is_cheapest: true on every route matching the lowest valid total_fare in cents.
// Ignores routes without a valid fare and marks all tied routes as cheapest.
function markCheapestRoutes(routes) {
  if (!Array.isArray(routes) || routes.length === 0) return [];

  let lowestCents = null;
  for (const route of routes) {
    const cents = fareToCentsInt(route?.total_fare);
    if (cents !== null && (lowestCents === null || cents < lowestCents)) {
      lowestCents = cents;
    }
  }

  // The search lists the same route at several departure times. Those are one route option,
  // so only its earliest departure gets the label; a different route with the same lowest
  // fare gets its own label.
  const labelled = new Map();
  routes.forEach((route, index) => {
    if (
      lowestCents === null ||
      fareToCentsInt(route?.total_fare) !== lowestCents
    )
      return;
    const key = routeKey(route);
    const current = labelled.get(key);
    if (
      current === undefined ||
      departSeconds(route) < departSeconds(routes[current])
    ) {
      labelled.set(key, index);
    }
  });
  const cheapestIndexes = new Set(labelled.values());

  return routes.map((route, index) => ({
    ...route,
    is_cheapest: cheapestIndexes.has(index),
  }));
}

// The agencies and route numbers in order, e.g. "ttc|2||||ttc|510".
function routeKey(route) {
  return [
    route.agency_1,
    route.route_1,
    route.agency_mid,
    route.route_mid,
    route.agency_2,
    route.route_2,
  ]
    .map((part) => part ?? "")
    .join("|");
}

// Departure of the first ride in seconds after midnight ("8:02:14" -> 28934).
function departSeconds(route) {
  const [h = 0, m = 0, s = 0] = String(route.depart_1 ?? "")
    .split(":")
    .map(Number);
  return h * SECONDS_PER_HOUR + m * SECONDS_PER_MINUTE + s;
}

// Works out the fare lines and total for one route, using the given price for each agency.
// Returns null when an agency on the route has no fare.
function priceRoute(route, prices, options) {
  const agency1 = route.agency_1 ? String(route.agency_1).toLowerCase() : null;
  const agency2 = route.agency_2 ? String(route.agency_2).toLowerCase() : null;

  const leg1Fare = agency1 ? prices.get(agency1) : undefined;
  const leg2Fare = agency2 ? prices.get(agency2) : undefined;

  if (leg1Fare === undefined || (agency2 && leg2Fare === undefined))
    return null;

  const breakdown = [
    { agency_id: agency1, amount: toCents(leg1Fare), type: "agency" },
  ];
  let total = leg1Fare;

  if (agency2 && agency1 !== agency2) {
    const transferMinutes = calculateMinutesBetween(
      route.depart_1,
      route.depart_2,
    );
    const isPresto = options.paymentMethod !== "cash";
    const isGoTransit = agency1 === "gotransit" || agency2 === "gotransit";
    const timeLimit =
      agency1 === "gotransit"
        ? GO_TRANSFER_WINDOW_MINUTES
        : TRANSFER_WINDOW_MINUTES;
    const isOneFareEligible =
      ONE_FARE_AGENCIES.has(agency1) &&
      ONE_FARE_AGENCIES.has(agency2) &&
      isPresto &&
      transferMinutes <= timeLimit;

    if (isOneFareEligible && !isGoTransit) {
      breakdown.push({
        type: "transfer",
        from_agency: agency1,
        to_agency: agency2,
        amount: 0,
      });
    } else if (isOneFareEligible && isGoTransit) {
      breakdown.push({
        agency_id: agency2,
        amount: toCents(leg2Fare),
        type: "agency",
      });
      const oneFareTotal = agency1 === "gotransit" ? leg1Fare : leg2Fare;
      const discount = leg1Fare + leg2Fare - oneFareTotal;
      if (discount > MIN_DISCOUNT_DOLLARS) {
        breakdown.push({
          type: "discount",
          description: "One Fare Transfer Discount",
          amount: -toCents(discount),
        });
      }
      total = oneFareTotal;
    } else {
      breakdown.push({
        type: "transfer",
        from_agency: agency1,
        to_agency: agency2,
        amount: toCents(leg2Fare),
      });
      total += leg2Fare;
    }
  }

  return { breakdown, total: toCents(Math.max(0, total)) };
}

// Sort order for "Lowest fare": lowest total first, then the shorter travel time.
// Routes with no fare go last, and routes with no travel time go after timed ones.
function compareRoutesByLowestFare(a, b) {
  const fareA =
    typeof a?.total_fare === "number" && Number.isFinite(a.total_fare)
      ? a.total_fare
      : null;
  const fareB =
    typeof b?.total_fare === "number" && Number.isFinite(b.total_fare)
      ? b.total_fare
      : null;

  if (fareA !== null && fareB !== null) {
    if (fareA !== fareB) return fareA - fareB;
  } else if (fareA !== null) {
    return -1;
  } else if (fareB !== null) {
    return 1;
  }

  const timeA =
    typeof a?.travel_time_minutes === "number" &&
    Number.isFinite(a.travel_time_minutes)
      ? a.travel_time_minutes
      : null;
  const timeB =
    typeof b?.travel_time_minutes === "number" &&
    Number.isFinite(b.travel_time_minutes)
      ? b.travel_time_minutes
      : null;

  if (timeA !== null && timeB !== null) {
    return timeA - timeB;
  }
  if (timeA !== null) return -1;
  if (timeB !== null) return 1;
  return 0;
}

// Adds fare_breakdown, total_fare, and travel_time_minutes to each route.
// The agency lines show the regular (adult) fares. For a discounted rider category,
// one more line shows the category discount, so the lines always add up to the total.
async function attachRouteFares(routes, options = {}) {
  if (!routes || routes.length === 0) return [];
  const { discounts, categoryName } = await loadCategoryDiscounts(
    options.categoryId,
  );
  const agencyIds = new Set();
  for (const route of routes) {
    if (route.agency_1) agencyIds.add(String(route.agency_1).toLowerCase());
    if (route.agency_2) agencyIds.add(String(route.agency_2).toLowerCase());
  }
  const noFare = (route) => ({
    ...route,
    travel_time_minutes: calculateTripTravelTimeMinutes(route),
    fare_breakdown: [],
    total_fare: null,
  });
  if (agencyIds.size === 0) return routes.map(noFare);

  const fareResult = await pool.query(
    "SELECT fare_id, price, payment_method, agency_id FROM fares WHERE agency_id = ANY($1) ORDER BY fare_id ASC",
    [Array.from(agencyIds)],
  );

  const rowsByAgency = new Map();
  for (const row of fareResult.rows) {
    const key = String(row.agency_id || "").toLowerCase();
    if (!rowsByAgency.has(key)) rowsByAgency.set(key, []);
    rowsByAgency.get(key).push(row);
  }

  const regularPrices = new Map();
  const discountedPrices = new Map();
  for (const [agencyId, rows] of rowsByAgency.entries()) {
    const fare = pickAdultPrestoFare(rows);
    if (fare !== null) {
      regularPrices.set(agencyId, fare);
      discountedPrices.set(
        agencyId,
        applyDiscount(fare, discounts.get(agencyId)),
      );
    }
  }

  return routes.map((route) => {
    const regular = priceRoute(route, regularPrices, options);
    if (!regular) return noFare(route);

    const discounted = priceRoute(route, discountedPrices, options);
    const discountAmount = toCents(regular.total - discounted.total);
    const breakdown = [...regular.breakdown];
    if (discountAmount > 0) {
      breakdown.push({
        type: "discount",
        kind: "rider_category",
        category: categoryName,
        description: categoryName
          ? `${categoryName} discount`
          : "Rider category discount",
        amount: -discountAmount,
      });
    }
    let transfer_count = 0;
    if (route.agency_mid) {
      transfer_count = 2;
    } else if (route.agency_2) {
      transfer_count = 1;
    }

    return {
      ...route,
      transfer_count,
      type_1: getVehicleType(route.route_type_1),
      type_mid:
        route.route_type_mid != null
          ? getVehicleType(route.route_type_mid)
          : null,
      type_2:
        route.route_type_2 != null ? getVehicleType(route.route_type_2) : null,
      travel_time_minutes: calculateTripTravelTimeMinutes(route),
      fare_breakdown: breakdown,
      total_fare: discounted.total,
    };
  });
}

module.exports = {
  attachRouteFares,
  applyDiscount,
  calculateTripTravelTimeMinutes,
  compareRoutesByLowestFare,
  markCheapestRoutes,
};
