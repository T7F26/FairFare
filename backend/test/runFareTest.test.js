"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const pool = require("../src/db");
const app = require("../src/index");
const { nextWeekday, paymentMethodName } = require("../src/fareTestRunner");

// Unit tests for Run Fare Test (task #118).
// The database is mocked: one saved test trip from Kipling to Union, and one TTC route found for it.

const savedTrip = {
  test_id: 4,
  origin_stop_id: "KIP",
  destination_stop_id: "UN",
  category_id: null,
  payment_method: 1,
  start_lat: 43.637,
  start_lon: -79.536,
  end_lat: 43.645,
  end_lon: -79.38,
};

const ttcRoute = {
  agency_1: "ttc",
  route_1: "2",
  depart_1: "08:02:00",
  arrive_1: "08:30:00",
  agency_2: null,
  route_2: null,
  depart_2: null,
  arrive_2: null,
  agency_mid: null,
};

// officialFare is the fare saved with the trip; routes is what the route search returns.
function mockDatabase(t, { officialFare, routes = [ttcRoute], tripIds = [4] }) {
  const calls = [];
  t.mock.method(pool, "query", async (sql, parameters = []) => {
    calls.push({ sql, parameters });
    if (sql.includes("FROM fare_test ft")) {
      return {
        rows: tripIds.includes(parameters[0])
          ? [{ ...savedTrip, official_fare: officialFare }]
          : [],
      };
    }
    if (sql.includes("SELECT test_id FROM fare_test")) {
      return { rows: tripIds.map((id) => ({ test_id: id })) };
    }
    if (sql.includes("find_routes")) return { rows: routes };
    if (sql.includes("FROM fares")) {
      return {
        rows: [
          {
            fare_id: "ttc_adult",
            price: "3.30",
            payment_method: 1,
            agency_id: "ttc",
          },
        ],
      };
    }
    if (sql.includes("UPDATE fare_test")) {
      const [calculatedFare, result, testId] = parameters;
      return {
        rows: [
          {
            ...savedTrip,
            test_id: testId,
            official_fare: officialFare,
            calculated_fare: calculatedFare,
            result,
          },
        ],
      };
    }
    return { rows: [] };
  });
  return calls;
}

test("a test trip with the right official fare passes", async (t) => {
  const calls = mockDatabase(t, { officialFare: "3.30" });

  const res = await request(app).post("/api/fare-tests/4/run");

  assert.equal(res.status, 200);
  assert.equal(res.body.result, "Pass");
  assert.equal(res.body.calculated_fare, 3.3);
  assert.equal(res.body.difference, 0);
  const update = calls.find((call) => call.sql.includes("UPDATE fare_test"));
  assert.deepEqual(update.parameters, [3.3, "Pass", 4]);
});

test("a test trip with a different official fare fails and shows the difference", async (t) => {
  mockDatabase(t, { officialFare: "4.00" });

  const res = await request(app).post("/api/fare-tests/4/run");

  assert.equal(res.status, 200);
  assert.equal(res.body.result, "Fail");
  assert.equal(res.body.calculated_fare, 3.3);
  assert.equal(res.body.official_fare, "4.00");
  assert.equal(res.body.difference, -0.7);
});

test("the trip is searched at 08:00 on the next weekday, without two-transfer routes", async (t) => {
  const calls = mockDatabase(t, { officialFare: "3.30" });

  await request(app).post("/api/fare-tests/4/run");

  const search = calls.find((call) => call.sql.includes("find_routes"));
  assert.equal(search.parameters[4], "08:00:00");
  assert.equal(search.parameters[5], nextWeekday());
  assert.match(
    search.sql,
    /find_routes\(\$1, \$2, \$3, \$4, \$5, \$6, false\)/,
  );
});

test("a trip with no routes is saved as No routes found", async (t) => {
  mockDatabase(t, { officialFare: "3.30", routes: [] });

  const res = await request(app).post("/api/fare-tests/4/run");

  assert.equal(res.status, 200);
  assert.equal(res.body.result, "No routes found");
  assert.equal(res.body.difference, null);
});

test("running a test trip that does not exist returns 404", async (t) => {
  mockDatabase(t, { officialFare: "3.30" });

  const res = await request(app).post("/api/fare-tests/99/run");

  assert.equal(res.status, 404);
});

test("running a test with an invalid ID returns 400", async (t) => {
  mockDatabase(t, { officialFare: "3.30" });

  const res = await request(app).post("/api/fare-tests/abc/run");

  assert.equal(res.status, 400);
});

test("Run all gives every saved test trip a result", async (t) => {
  mockDatabase(t, { officialFare: "3.30", tripIds: [4, 5, 6] });

  const res = await request(app).post("/api/fare-tests/run-all");

  assert.equal(res.status, 200);
  assert.equal(res.body.results.length, 3);
  assert.deepEqual(
    res.body.results.map((r) => r.test_id),
    [4, 5, 6],
  );
  for (const r of res.body.results) assert.equal(r.result, "Pass");
});

test("next weekday skips Saturday and Sunday", () => {
  assert.equal(nextWeekday(new Date(2026, 11, 4)), "2026-12-07"); // Friday -> Monday
  assert.equal(nextWeekday(new Date(2026, 11, 6)), "2026-12-07"); // Sunday -> Monday
  assert.equal(nextWeekday(new Date(2026, 11, 7)), "2026-12-08"); // Monday -> Tuesday
});

test("payment method 0 is cash and 1 is PRESTO", () => {
  assert.equal(paymentMethodName(0), "cash");
  assert.equal(paymentMethodName(1), "presto");
  assert.throws(() => paymentMethodName(3));
});
