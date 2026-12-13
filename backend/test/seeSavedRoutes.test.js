"use strict";

// Unit tests for See Saved Routes: GET /api/favorites only returns the
// logged-in rider's saved routes, newest first.
const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const pool = require("../src/db");
const app = require("../src/index");

const SAVED = [
  {
    journey_id: 5,
    start_name: "Square One",
    start_lat: 43.59,
    start_lon: -79.64,
    end_name: "Sheridan College Davis Campus",
    end_lat: 43.65,
    end_lon: -79.73,
    added_at: "2026-12-09T23:30:00Z",
  },
  {
    journey_id: 4,
    start_name: "Square One",
    start_lat: 43.59,
    start_lon: -79.64,
    end_name: "Cooksville GO",
    end_lat: 43.58,
    end_lon: -79.62,
    added_at: "2026-12-09T21:52:00Z",
  },
];

// Mocks the session lookup for one user and records the favorites query.
function mockDatabase(t, { userId = 7, favorites = SAVED } = {}) {
  const calls = [];
  t.mock.method(pool, "query", async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes("FROM sessions")) {
      return {
        rows: userId
          ? [
              {
                user_id: userId,
                email: "rider@example.com",
                username: "rider@example.com",
              },
            ]
          : [],
      };
    }
    if (sql.includes("FROM favorites")) return { rows: favorites };
    return { rows: [] };
  });
  return calls;
}

test("loads only the logged-in rider's saved routes", async (t) => {
  const calls = mockDatabase(t, { userId: 7 });

  const res = await request(app)
    .get("/api/favorites")
    .set("Authorization", "Bearer token-7");

  assert.equal(res.status, 200);
  const query = calls.find((c) => c.sql.includes("FROM favorites"));
  assert.match(query.sql, /WHERE user_id = \$1/);
  assert.deepEqual(query.params, [7]);
});

test("lists saved routes newest first with start, destination and saved date", async (t) => {
  const calls = mockDatabase(t);

  const res = await request(app)
    .get("/api/favorites")
    .set("Authorization", "Bearer token-7");

  const query = calls.find((c) => c.sql.includes("FROM favorites"));
  assert.match(query.sql, /ORDER BY added_at DESC/);
  assert.equal(res.body.length, 2);
  assert.equal(res.body[0].end_name, "Sheridan College Davis Campus");
  assert.equal(res.body[1].end_name, "Cooksville GO");
  for (const route of res.body) {
    assert.ok(route.start_name && route.end_name && route.added_at);
  }
});

test("returns an empty list when the rider has no saved routes", async (t) => {
  mockDatabase(t, { favorites: [] });

  const res = await request(app)
    .get("/api/favorites")
    .set("Authorization", "Bearer token-7");

  assert.equal(res.status, 200);
  assert.deepEqual(res.body, []);
});

test("returns 401 and reads no routes for a logged-out or unknown token", async (t) => {
  const calls = mockDatabase(t, { userId: null });

  const res = await request(app)
    .get("/api/favorites")
    .set("Authorization", "Bearer old-token");

  assert.equal(res.status, 401);
  assert.equal(res.body.error, "Not logged in");
  assert.ok(!calls.some((c) => c.sql.includes("FROM favorites")));
});

test("returns 500 with a message when the saved routes cannot be loaded", async (t) => {
  t.mock.method(pool, "query", async (sql) => {
    if (sql.includes("FROM sessions")) return { rows: [{ user_id: 7 }] };
    throw new Error("database down");
  });
  t.mock.method(console, "error", () => {});

  const res = await request(app)
    .get("/api/favorites")
    .set("Authorization", "Bearer token-7");

  assert.equal(res.status, 500);
  assert.equal(res.body.error, "Could not load saved routes.");
});
