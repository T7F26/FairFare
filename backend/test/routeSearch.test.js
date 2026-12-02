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
  total_fare: 0,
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
