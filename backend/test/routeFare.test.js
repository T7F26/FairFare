// Unit tests for See Total Fare: the total fare worked out for each route option.
// The database is faked with t.mock, so these tests don't need Neon.

const test = require("node:test");
const assert = require("node:assert");
const pool = require("../src/db");
const { attachRouteFares, compareRoutesByLowestFare } = require("../src/routeFare");

const fares = [
  { fare_id: "ttc_youth_presto", agency_id: "ttc", price: "2.35", payment_method: 0 },
  { fare_id: "ttc_adult_presto", agency_id: "ttc", price: "3.30", payment_method: 0 },
  { fare_id: "ttc_senior_presto", agency_id: "ttc", price: "2.25", payment_method: 0 },
  { fare_id: "miway_adult_presto", agency_id: "miway", price: "3.50", payment_method: 0 },
  { fare_id: "go_adult_presto", agency_id: "gotransit", price: "6.40", payment_method: 0 },
  { fare_id: "up_adult_presto", agency_id: "up_express", price: "9.25", payment_method: 0 },
];

function mockFares(t, rows = fares) {
  t.mock.method(pool, "query", async () => ({ rows }));
}

const leg = (agency1, agency2 = null) => ({
  agency_1: agency1, route_1: "1", agency_2: agency2, route_2: agency2 ? "2" : null,
});

test("gives every route option one total fare", async (t) => {
  mockFares(t);

  const routes = await attachRouteFares([leg("ttc"), leg("miway"), leg("gotransit")]);

  assert.strictEqual(routes.length, 3);
  assert.deepStrictEqual(routes.map((r) => r.total_fare), [3.3, 3.5, 6.4]);
});

test("uses the adult PRESTO fare, matching the TTC published adult fare", async (t) => {
  mockFares(t);

  const [route] = await attachRouteFares([leg("ttc")]);

  // Not the youth ($2.35) or senior ($2.25) row.
  assert.strictEqual(route.total_fare, 3.3);
});

test("charges the GO fare when a trip starts on GO and transfers to the TTC", async (t) => {
  mockFares(t);

  const [route] = await attachRouteFares([leg("gotransit", "ttc")]);

  assert.strictEqual(route.total_fare, 6.4);
});

test("adds both fares when one agency is not part of One Fare", async (t) => {
  mockFares(t);

  const [route] = await attachRouteFares([leg("ttc", "up_express")]);

  assert.strictEqual(route.total_fare, 12.55);
});

test("matches agency IDs regardless of letter case", async (t) => {
  mockFares(t);

  const [route] = await attachRouteFares([leg("TTC")]);

  assert.strictEqual(route.total_fare, 3.3);
});

test("keeps the route details and only adds total_fare", async (t) => {
  mockFares(t);
  const original = { ...leg("ttc"), start_stop_name: "Finch Station", end_stop_name: "Union Station" };

  const [route] = await attachRouteFares([original]);

  assert.deepStrictEqual(route, {
    ...original,
    travel_time_minutes: null,
    vehicle_type_1: 'Transit',
    vehicle_type_2: null,
    vehicle_type_mid: null,
    fare_breakdown: [{ agency_id: "ttc", amount: 3.30, type: "agency" }],
    total_fare: 3.3,
    transfer_count: 0
  });
});

test("calculates travel time in minutes for a single-leg trip", async (t) => {
  mockFares(t);

  const [route] = await attachRouteFares([
    { ...leg("ttc"), depart_1: "08:00:00", arrive_1: "08:45:00" },
  ]);

  assert.strictEqual(route.travel_time_minutes, 45);
});

test("calculates total travel time using arrive_2 for multi-leg trips", async (t) => {
  mockFares(t);

  const [route] = await attachRouteFares([
    {
      ...leg("ttc", "gotransit"),
      depart_1: "08:00:00",
      arrive_1: "08:30:00",
      depart_2: "08:40:00",
      arrive_2: "09:15:00",
    },
  ]);

  assert.strictEqual(route.travel_time_minutes, 75);
});

test("handles trips crossing midnight", async (t) => {
  mockFares(t);

  const [route] = await attachRouteFares([
    { ...leg("ttc"), depart_1: "23:45:00", arrive_1: "00:15:00" },
  ]);

  assert.strictEqual(route.travel_time_minutes, 30);
});

test("sorts routes by lowest total_fare ascending", () => {
  const sorted = [
    { route_1: "expensive", total_fare: 12.55, travel_time_minutes: 40 },
    { route_1: "mid", total_fare: 6.4, travel_time_minutes: 30 },
    { route_1: "cheapest", total_fare: 3.3, travel_time_minutes: 25 },
  ].sort(compareRoutesByLowestFare);

  assert.deepStrictEqual(
    sorted.map((r) => r.total_fare),
    [3.3, 6.4, 12.55]
  );
});

test("breaks ties on total_fare using faster travel_time_minutes first", () => {
  const sorted = [
    { route_1: "slow", total_fare: 3.3, travel_time_minutes: 50 },
    { route_1: "fast", total_fare: 3.3, travel_time_minutes: 20 },
    { route_1: "mid", total_fare: 3.3, travel_time_minutes: 35 },
  ].sort(compareRoutesByLowestFare);

  assert.deepStrictEqual(
    sorted.map((r) => r.route_1),
    ["fast", "mid", "slow"]
  );
});

test("places routes with null total_fare after priced routes", () => {
  const sorted = [
    { route_1: "unpriced", total_fare: null, travel_time_minutes: 15 },
    { route_1: "miway", total_fare: 3.5, travel_time_minutes: 30 },
    { route_1: "ttc", total_fare: 3.3, travel_time_minutes: 30 },
  ].sort(compareRoutesByLowestFare);

  assert.deepStrictEqual(
    sorted.map((r) => r.route_1),
    ["ttc", "miway", "unpriced"]
  );
  assert.deepStrictEqual(
    sorted.map((r) => r.total_fare),
    [3.3, 3.5, null]
  );
});