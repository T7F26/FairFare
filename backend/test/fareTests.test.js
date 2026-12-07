"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const pool = require("../src/db");
const app = require("../src/index");

// Unit tests for saving a test trip (Enter Test Trip, tasks #111 and #112).
// The database is mocked, so these tests check what POST /api/fare-tests accepts and rejects.
const completeTrip = {
  origin_stop_id: "STC",
  destination_stop_id: "UN",
  category_id: 1,
  payment_method: 1,
  official_fare: 3.3,
};

function mockInsert(t) {
  const calls = [];
  t.mock.method(pool, "query", async (sql, parameters = []) => {
    calls.push({ sql, parameters });
    return { rowCount: 1, rows: [{ test_id: 7, ...completeTrip }] };
  });
  return calls;
}

test("a complete test trip is saved", async (t) => {
  const calls = mockInsert(t);

  const res = await request(app).post("/api/fare-tests").send(completeTrip);

  assert.equal(res.status, 201);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].parameters, [1, "STC", "UN", 1, 3.3]);
});

for (const [name, officialFare] of [
  ["an empty official fare", ""],
  ["an official fare of only spaces", "   "],
  ["a missing official fare", undefined],
  ["a null official fare", null],
]) {
  test(`${name} is rejected and not saved as $0.00`, async (t) => {
    const calls = mockInsert(t);

    const res = await request(app)
      .post("/api/fare-tests")
      .send({ ...completeTrip, official_fare: officialFare });

    assert.equal(res.status, 400);
    assert.equal(res.body.error, "Enter the official fare");
    assert.equal(calls.length, 0);
  });
}

test("an official fare with letters is rejected", async (t) => {
  const calls = mockInsert(t);

  const res = await request(app)
    .post("/api/fare-tests")
    .send({ ...completeTrip, official_fare: "abc" });

  assert.equal(res.status, 400);
  assert.equal(calls.length, 0);
});
