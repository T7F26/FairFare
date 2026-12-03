// Unit tests for Run Search: POST /api/search/routes (#71)
// The database is faked with t.mock, so these tests don't need Neon.

const test = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const pool = require("../src/db");
const app = require("../src/index");

const SEARCH_URL = "/api/search/routes";

// Scarborough Town Centre to Union Station at 8:00 AM (acceptance test 1)
const validSearch = {
  start_lat: 43.7756,
  start_lon: -79.2579,
  end_lat: 43.6453,
  end_lon: -79.3806,
  departure_time: "08:00:00",
  travel_date: "2026-12-02",
};

const sampleRoute = {
  agency_1: "ttc", route_1: "1", depart_1: "08:05:00", arrive_1: "08:40:00",
  agency_2: null, route_2: null, depart_2: null, arrive_2: null,
  transfer_stop: null, start_stop_name: "Scarborough Centre Station", end_stop_name: "Union Station",
  total_fare: null,
};

// Replace the database call and remember what the route sent to it.
function mockSearch(t, result) {
  const calls = [];
  t.mock.method(pool, "query", async (sql, params) => {
    calls.push({ sql, params });
    if (result instanceof Error) throw result;
    return { rows: result };
  });
  return calls;
}

// Replace the database call with separate route results and fare rows.
function mockSearchWithFares(t, routeRows, fareRows = []) {
  const calls = [];
  t.mock.method(pool, "query", async (sql, params) => {
    calls.push({ sql, params });
    if (routeRows instanceof Error) throw routeRows;
    if (/FROM fares/i.test(sql)) {
      return { rows: fareRows };
    }
    return { rows: routeRows };
  });
  return calls;
}

test("returns the routes found for a valid search", async (t) => {
  const calls = mockSearch(t, [sampleRoute]);

  const response = await request(app).post(SEARCH_URL).send(validSearch);

  assert.strictEqual(response.status, 200);
  assert.deepStrictEqual(response.body.routes, [sampleRoute]);
  assert.strictEqual(calls.length, 2);
  assert.match(calls[0].sql, /find_routes/);
  assert.deepStrictEqual(calls[0].params, [
    43.7756, -79.2579, 43.6453, -79.3806, "08:00:00", "2026-12-02",
  ]);
});

test("returns NO_ROUTES_FOUND when no route runs at that time", async (t) => {
  mockSearch(t, []);

  const response = await request(app)
    .post(SEARCH_URL)
    .send({ ...validSearch, departure_time: "03:30:00" });

  assert.strictEqual(response.status, 404);
  assert.deepStrictEqual(response.body, {
    code: "NO_ROUTES_FOUND",
    message: "No routes found for this time.",
  });
});

test("rejects a search with a missing starting point, destination or time", async (t) => {
  const calls = mockSearch(t, [sampleRoute]);

  for (const field of ["start_lat", "start_lon", "end_lat", "end_lon", "departure_time"]) {
    const body = { ...validSearch };
    delete body[field];

    const response = await request(app).post(SEARCH_URL).send(body);

    assert.strictEqual(response.status, 400, `missing ${field}`);
    assert.strictEqual(response.body.code, "MISSING_FIELDS");
  }
  // No search runs when a field is missing.
  assert.strictEqual(calls.length, 0);
});

test("uses today's local date when no travel date is sent", async (t) => {
  const calls = mockSearch(t, [sampleRoute]);
  const { travel_date: _unused, ...withoutDate } = validSearch;

  const response = await request(app).post(SEARCH_URL).send(withoutDate);

  assert.strictEqual(response.status, 200);
  assert.strictEqual(calls[0].params[5], new Date().toLocaleDateString("en-CA"));
});

test("returns SEARCH_FAILED when the database search fails", async (t) => {
  mockSearch(t, new Error("database unavailable"));
  t.mock.method(console, "error", () => {});

  const response = await request(app).post(SEARCH_URL).send(validSearch);

  assert.strictEqual(response.status, 500);
  assert.deepStrictEqual(response.body, {
    code: "SEARCH_FAILED",
    message: "An error occurred while searching for routes.",
  });
});

test("picks adult PRESTO fare and charges first agency for One Fare transfers", async (t) => {
  const transferRoute = {
    agency_1: "miway", route_1: "10", depart_1: "08:05:00", arrive_1: "08:40:00",
    agency_2: "ttc", route_2: "1", depart_2: "08:45:00", arrive_2: "09:15:00",
    transfer_stop: "Islington Station",
    start_stop_name: "Square One",
    end_stop_name: "Yonge-Bloor Station",
    total_fare: null,
  };

  const fares = [
    { fare_id: "ttc_youth", agency_id: "ttc", price: "2.30", payment_method: 0 },
    { fare_id: "ttc_adult_presto", agency_id: "ttc", price: "3.30", payment_method: 0 },
    { fare_id: "miway_adult_presto", agency_id: "miway", price: "3.10", payment_method: 0 },
  ];

  mockSearchWithFares(t, [transferRoute], fares);

  const response = await request(app).post(SEARCH_URL).send(validSearch);

  assert.strictEqual(response.status, 200);
  assert.strictEqual(response.body.routes[0].total_fare, 3.1);
});

test("charges GO Transit fare when GO is one of the One Fare agencies", async (t) => {
  const goTransferRoute = {
    agency_1: "ttc", route_1: "1", depart_1: "08:05:00", arrive_1: "08:30:00",
    agency_2: "gotransit", route_2: "LW", depart_2: "08:35:00", arrive_2: "09:05:00",
    transfer_stop: "Union Station",
    start_stop_name: "Bloor-Yonge Station",
    end_stop_name: "Exhibition GO",
    total_fare: null,
  };

  const fares = [
    { fare_id: "ttc_adult_presto", agency_id: "ttc", price: "3.30", payment_method: 0 },
    { fare_id: "go_adult_presto", agency_id: "gotransit", price: "6.40", payment_method: 0 },
  ];

  mockSearchWithFares(t, [goTransferRoute], fares);

  const response = await request(app).post(SEARCH_URL).send(validSearch);

  assert.strictEqual(response.status, 200);
  assert.strictEqual(response.body.routes[0].total_fare, 6.4);
});

test("charges one fare when both legs use the same agency", async (t) => {
  const sameAgencyRoute = {
    agency_1: "ttc", route_1: "1", depart_1: "08:05:00", arrive_1: "08:30:00",
    agency_2: "ttc", route_2: "2", depart_2: "08:35:00", arrive_2: "09:00:00",
    transfer_stop: "Bloor-Yonge Station",
    start_stop_name: "Finch Station",
    end_stop_name: "Kennedy Station",
    total_fare: null,
  };

  const fares = [
    { fare_id: "ttc_adult_presto", agency_id: "ttc", price: "3.30", payment_method: 0 },
  ];

  mockSearchWithFares(t, [sameAgencyRoute], fares);

  const response = await request(app).post(SEARCH_URL).send(validSearch);

  assert.strictEqual(response.status, 200);
  assert.strictEqual(response.body.routes[0].total_fare, 3.3);
});

test("returns null total_fare when a leg has no fare", async (t) => {
  const missingFareRoute = {
    agency_1: "ttc", route_1: "1", depart_1: "08:05:00", arrive_1: "08:30:00",
    agency_2: "yrt", route_2: "99", depart_2: "08:35:00", arrive_2: "09:10:00",
    transfer_stop: "Finch Station",
    start_stop_name: "Union Station",
    end_stop_name: "Richmond Hill Centre",
    total_fare: null,
  };

  const fares = [
    { fare_id: "ttc_adult_presto", agency_id: "ttc", price: "3.30", payment_method: 0 },
  ];

  mockSearchWithFares(t, [missingFareRoute], fares);

  const response = await request(app).post(SEARCH_URL).send(validSearch);

  assert.strictEqual(response.status, 200);
  assert.strictEqual(response.body.routes[0].total_fare, null);
});