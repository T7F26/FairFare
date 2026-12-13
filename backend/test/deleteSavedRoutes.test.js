// Unit tests for Delete Saved Route (#328): DELETE /api/favorites/:journeyId
const test = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const pool = require("../src/db");
const app = require("../src/index");

// Mocks the database: the session lookup returns user 7,
// and the delete returns the given rowCount (or throws).
function mockDatabase(t, { rowCount = 1, fail = false } = {}) {
  const calls = [];
  t.mock.method(pool, "query", async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes("FROM sessions")) {
      return { rows: [{ user_id: 7, email: "rider@example.com" }] };
    }
    if (sql.includes("DELETE FROM favorites")) {
      if (fail) throw new Error("database is down");
      return { rowCount };
    }
    return { rows: [] };
  });
  return calls;
}

test("deletes the saved route of the logged-in user and returns 204", async (t) => {
  const calls = mockDatabase(t, { rowCount: 1 });
  const res = await request(app)
    .delete("/api/favorites/12")
    .set("Authorization", "Bearer token-7");

  assert.strictEqual(res.status, 204);
  const del = calls.find((c) => c.sql.includes("DELETE FROM favorites"));
  assert.match(del.sql, /journey_id = \$1 AND user_id = \$2/);
  assert.deepStrictEqual(del.params, ["12", 7]);
});

test("returns 404 when the route does not exist or belongs to another user", async (t) => {
  mockDatabase(t, { rowCount: 0 });
  const res = await request(app)
    .delete("/api/favorites/99")
    .set("Authorization", "Bearer token-7");

  assert.strictEqual(res.status, 404);
  assert.strictEqual(res.body.error, "Saved route not found");
});

test("returns 401 for an unknown token and does not delete anything", async (t) => {
  const calls = [];
  t.mock.method(pool, "query", async (sql, params) => {
    calls.push({ sql, params });
    return { rows: [] };
  });
  const res = await request(app)
    .delete("/api/favorites/12")
    .set("Authorization", "Bearer bad-token");

  assert.strictEqual(res.status, 401);
  assert.strictEqual(
    calls.some((c) => c.sql.includes("DELETE FROM favorites")),
    false,
  );
});

test("returns 500 when the database fails", async (t) => {
  mockDatabase(t, { fail: true });
  t.mock.method(console, "error", () => {});
  const res = await request(app)
    .delete("/api/favorites/12")
    .set("Authorization", "Bearer token-7");

  assert.strictEqual(res.status, 500);
  assert.strictEqual(res.body.error, "Could not delete saved route.");
});
