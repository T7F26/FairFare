const test = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const pool = require("../src/db");
const app = require("../src/index");

test("GET /api/favorites - returns saved routes for the user, newest first", async (t) => {
  t.mock.method(pool, "query", async (sql, params) => {
    if (sql.includes("FROM sessions")) {
      return { rows: [{ user_id: 1, email: "test@test.com" }] };
    }
    if (sql.includes("FROM favorites")) {
      assert.deepStrictEqual(params, [1]);
      return {
        rows: [
          {
            journey_id: 2,
            start_name: "Union",
            start_lat: 43.6,
            start_lon: -79.3,
            end_name: "Kipling",
            end_lat: 43.6,
            end_lon: -79.5,
            added_at: "2026-12-09T12:00:00Z",
          },
          {
            journey_id: 1,
            start_name: "Finch",
            start_lat: 43.7,
            start_lon: -79.4,
            end_name: "Bloor",
            end_lat: 43.6,
            end_lon: -79.4,
            added_at: "2026-12-08T12:00:00Z",
          },
        ],
      };
    }
    return { rows: [] };
  });
  const res = await request(app)
    .get("/api/favorites")
    .set("Authorization", "Bearer fake-token-123");
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.length, 2);
  assert.strictEqual(res.body[0].start_name, "Union");
  assert.strictEqual(res.body[1].start_name, "Finch");
});
test("GET /api/favorites - returns 401 without a token", async () => {
  const res = await request(app).get("/api/favorites");
  assert.strictEqual(res.status, 401);
  assert.strictEqual(res.body.error, "Not logged in");
});
test("DELETE /api/favorites/:journeyId - successfully deletes a route", async (t) => {
  t.mock.method(pool, "query", async (sql, params) => {
    if (sql.includes("FROM sessions")) {
      return { rows: [{ user_id: 1, email: "test@test.com" }] };
    }
    if (sql.includes("DELETE FROM favorites")) {
      assert.deepStrictEqual(params, ["5", 1]);
      return { rowCount: 1 };
    }
    return { rows: [] };
  });
  const res = await request(app)
    .delete("/api/favorites/5")
    .set("Authorization", "Bearer fake-token-123");
  assert.strictEqual(res.status, 204);
  assert.strictEqual(res.text, "");
});
test("DELETE /api/favorites/:journeyId - returns 404 if route not found or owned by another user", async (t) => {
  t.mock.method(pool, "query", async (sql) => {
    if (sql.includes("FROM sessions")) {
      return { rows: [{ user_id: 1, email: "test@test.com" }] };
    }
    if (sql.includes("DELETE FROM favorites")) {
      return { rowCount: 0 };
    }
    return { rows: [] };
  });
  const res = await request(app)
    .delete("/api/favorites/5")
    .set("Authorization", "Bearer fake-token-123");
  assert.strictEqual(res.status, 404);
  assert.strictEqual(res.body.error, "Saved route not found");
});

test("DELETE /api/favorites/:journeyId - returns 401 without a token", async () => {
  const res = await request(app).delete("/api/favorites/5");
  assert.strictEqual(res.status, 401);
  assert.strictEqual(res.body.error, "Not logged in");
});
