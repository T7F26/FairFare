// Unit tests for See Transfer Cost: whether each transfer is free under One Fare or charged.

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
];

function mockDb(t) {
  t.mock.method(pool, "query", async (sql) =>
    sql.includes("agency_discounts") ? { rows: [] } : { rows: fares },
  );
}

// A two-leg trip; the second leg departs `minutesLater` after the first.
function trip(agency1, agency2, minutesLater = 30) {
  const hour = 8 + Math.floor(minutesLater / 60);
  const minute = minutesLater % 60;
  return {
    agency_1: agency1,
    route_1: "1",
    depart_1: "08:00:00",
    agency_2: agency2,
    route_2: "2",
    depart_2: agency2
      ? `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`
      : null,
  };
}

const transferLines = (route) =>
  route.fare_breakdown.filter((line) => line.type === "transfer");
const sumOfLines = (route) =>
  Math.round(
    route.fare_breakdown.reduce((sum, line) => sum + line.amount, 0) * 100,
  ) / 100;

test("a TTC-to-MiWay PRESTO transfer within two hours is free", async (t) => {
  mockDb(t);

  const [route] = await attachRouteFares([trip("ttc", "miway", 30)]);

  assert.deepStrictEqual(transferLines(route), [
    { type: "transfer", from_agency: "ttc", to_agency: "miway", amount: 0 },
  ]);
  assert.strictEqual(route.total_fare, 3.3);
});

test("a transfer at exactly two hours is still free", async (t) => {
  mockDb(t);

  const [route] = await attachRouteFares([trip("ttc", "miway", 120)]);

  assert.strictEqual(transferLines(route)[0].amount, 0);
  assert.strictEqual(route.total_fare, 3.3);
});

test("a transfer more than two hours after the first leg is charged", async (t) => {
  mockDb(t);

  const [route] = await attachRouteFares([trip("ttc", "miway", 150)]);

  assert.deepStrictEqual(transferLines(route), [
    { type: "transfer", from_agency: "ttc", to_agency: "miway", amount: 3.5 },
  ]);
  assert.strictEqual(route.total_fare, 6.8);
});

test("paying by cash charges the transfer", async (t) => {
  mockDb(t);

  const [route] = await attachRouteFares([trip("ttc", "miway", 30)], {
    paymentMethod: "cash",
  });

  assert.strictEqual(transferLines(route)[0].amount, 3.5);
  assert.strictEqual(route.total_fare, 6.8);
});

test("a TTC-to-GO PRESTO trip shows the One Fare discount as its own line", async (t) => {
  mockDb(t);

  const [route] = await attachRouteFares([trip("ttc", "gotransit", 30)]);
  const discounts = route.fare_breakdown.filter(
    (line) => line.type === "discount",
  );

  assert.deepStrictEqual(discounts, [
    {
      type: "discount",
      description: "One Fare Transfer Discount",
      amount: -3.3,
    },
  ]);
  assert.strictEqual(route.total_fare, 3.71);
});

test("a TTC-only trip has no transfer line", async (t) => {
  mockDb(t);

  const [route] = await attachRouteFares([trip("ttc", null)]);

  assert.deepStrictEqual(transferLines(route), []);
  assert.strictEqual(route.total_fare, 3.3);
});

test("the lines always add up to the total fare", async (t) => {
  mockDb(t);

  const routes = await attachRouteFares([
    trip("ttc", "miway", 30),
    trip("ttc", "miway", 150),
    trip("ttc", "gotransit", 30),
    trip("ttc", null),
  ]);

  for (const route of routes) {
    assert.strictEqual(sumOfLines(route), route.total_fare);
  }
});
