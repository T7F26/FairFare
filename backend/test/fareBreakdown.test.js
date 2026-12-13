// Unit tests for See Fare per Agency: the fare lines sent for each route's Fare Breakdown.
// The database is faked with t.mock, so these tests don't need Neon.

const test = require("node:test");
const assert = require("node:assert");
const pool = require("../src/db");
const { attachRouteFares } = require("../src/routeFare");

const fares = [
  {
    fare_id: "ttc_adult_presto",
    agency_id: "ttc",
    price: "3.30",
    payment_method: 0,
  },
  {
    fare_id: "miway_adult_presto",
    agency_id: "miway",
    price: "3.50",
    payment_method: 0,
  },
  {
    fare_id: "gotransit_adult_presto",
    agency_id: "gotransit",
    price: "3.71",
    payment_method: 0,
  },
  {
    fare_id: "up_adult_presto",
    agency_id: "up_express",
    price: "9.25",
    payment_method: 0,
  },
];

// Fares come back for any fare query; discounts come back only for the discount query.
function mockDb(t, discounts = []) {
  t.mock.method(pool, "query", async (sql) => {
    if (sql.includes("agency_discounts")) return { rows: discounts };
    return { rows: fares };
  });
}

const trip = (agency1, agency2 = null) => ({
  agency_1: agency1,
  route_1: "LW",
  agency_2: agency2,
  route_2: agency2 ? "97" : null,
});

const agencyLines = (route) =>
  route.fare_breakdown.filter(
    (line) => line.type === "agency" || line.type === "transfer",
  );
const sumOfLines = (route) =>
  Math.round(
    route.fare_breakdown.reduce((sum, line) => sum + line.amount, 0) * 100,
  ) / 100;

test("a GO-to-TTC trip has separate GO Transit and TTC fare lines", async (t) => {
  mockDb(t);

  const [route] = await attachRouteFares([trip("gotransit", "ttc")]);

  assert.deepStrictEqual(
    agencyLines(route).map(({ agency_id, amount }) => ({ agency_id, amount })),
    [
      { agency_id: "gotransit", amount: 3.71 },
      { agency_id: "ttc", amount: 3.3 },
    ],
  );
});

test("the agency lines and transfer discount add up to the total fare", async (t) => {
  mockDb(t);

  const routes = await attachRouteFares([
    trip("gotransit", "ttc"),
    trip("ttc", "gotransit"),
    trip("ttc", "miway"),
    trip("up_express", "ttc"),
  ]);

  for (const route of routes) {
    assert.strictEqual(sumOfLines(route), route.total_fare);
  }
  assert.deepStrictEqual(
    routes.map((r) => r.total_fare),
    [3.71, 3.71, 3.3, 12.55],
  );
});

test("a One Fare transfer with GO shows the discount as its own line", async (t) => {
  mockDb(t);

  const [route] = await attachRouteFares([trip("ttc", "gotransit")]);
  const discounts = route.fare_breakdown.filter(
    (line) => line.type === "discount",
  );

  assert.strictEqual(discounts.length, 1);
  assert.strictEqual(discounts[0].amount, -3.3);
  assert.strictEqual(route.total_fare, 3.71);
});

test("a TTC-only trip has one TTC fare line", async (t) => {
  mockDb(t);

  const [route] = await attachRouteFares([trip("ttc")]);

  assert.deepStrictEqual(route.fare_breakdown, [
    { agency_id: "ttc", amount: 3.3, type: "agency" },
  ]);
  assert.strictEqual(route.total_fare, 3.3);
});

test("a trip that uses the same agency twice has one line for that agency", async (t) => {
  mockDb(t);

  const [route] = await attachRouteFares([trip("ttc", "ttc")]);

  assert.deepStrictEqual(route.fare_breakdown, [
    { agency_id: "ttc", amount: 3.3, type: "agency" },
  ]);
  assert.strictEqual(route.total_fare, 3.3);
});

test("a route with a missing agency fare has no lines and no total", async (t) => {
  mockDb(t);

  const [route] = await attachRouteFares([trip("ttc", "yrt")]);

  assert.deepStrictEqual(route.fare_breakdown, []);
  assert.strictEqual(route.total_fare, null);
});

test("a discounted rider category adds one discount line under the regular fares", async (t) => {
  mockDb(t, [
    { agency_id: "ttc", discount_percentage: "20.00", category_name: "Senior" },
  ]);

  const [route] = await attachRouteFares([trip("ttc")], { categoryId: 5 });

  assert.deepStrictEqual(route.fare_breakdown, [
    { agency_id: "ttc", amount: 3.3, type: "agency" },
    {
      type: "discount",
      kind: "rider_category",
      category: "Senior",
      description: "Senior discount",
      amount: -0.66,
    },
  ]);
  assert.strictEqual(route.total_fare, 2.64);
  assert.strictEqual(sumOfLines(route), route.total_fare);
});
