"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const pool = require("../src/db");
const app = require("../src/index");

const URL = "/api/route-path";

test("returns each leg with stops in route order", async (t) => {
  const calls = [];

  t.mock.method(pool, "query", async (sql, params) => {
    calls.push({ sql, params });

    return {
      rows: [
        {
          leg_index: 1,
          stop_sequence: 1,
          stop_id: "A",
          stop_name: "Start",
          stop_lat: "43.7",
          stop_lon: "-79.3",
        },
        {
          leg_index: 1,
          stop_sequence: 2,
          stop_id: "B",
          stop_name: "Transfer",
          stop_lat: "43.72",
          stop_lon: "-79.32",
        },
        {
          leg_index: 2,
          stop_sequence: 3,
          stop_id: "B",
          stop_name: "Transfer",
          stop_lat: "43.72",
          stop_lon: "-79.32",
        },
        {
          leg_index: 2,
          stop_sequence: 4,
          stop_id: "C",
          stop_name: "Destination",
          stop_lat: "43.75",
          stop_lon: "-79.35",
        },
      ],
    };
  });

  const response = await request(app)
    .get(URL)
    .query({ legs: "trip1:A:B:1:2,trip2:B:C:3:4" });

  assert.equal(response.status, 200);
  assert.equal(response.body.legs.length, 2);

  assert.deepEqual(
    response.body.legs[0].stops.map((stop) => stop.stop_id),
    ["A", "B"],
  );

  assert.deepEqual(
    response.body.legs[1].stops.map((stop) => stop.stop_id),
    ["B", "C"],
  );

  assert.deepEqual(
    response.body.legs[0].stops.map((stop) => stop.stop_sequence),
    [1, 2],
  );

  assert.equal(response.body.legs[0].stops[0].stop_lat, 43.7);
  assert.equal(response.body.legs[1].stops[1].stop_lon, -79.35);

  assert.match(
    calls[0].sql,
    /ORDER BY bounds\.leg_index, times\.stop_sequence/,
  );
  assert.deepEqual(JSON.parse(calls[0].params[0]), [
    {
      trip_id: "trip1",
      from_stop_id: "A",
      to_stop_id: "B",
      from_sequence: 1,
      to_sequence: 2,
    },
    {
      trip_id: "trip2",
      from_stop_id: "B",
      to_stop_id: "C",
      from_sequence: 3,
      to_sequence: 4,
    },
  ]);
});

test("rejects missing or invalid route legs with HTTP 400", async (t) => {
  const database = t.mock.method(pool, "query", async () => {
    throw new Error("Database should not be called");
  });

  const invalidInputs = [
    null,
    "",
    "invalid",
    "trip1:A",
    "trip1:A:B:5:3",
    "trip1:A:B:abc:5",
    "trip1:A:B,trip2:B:C,trip3:C:D,trip4:D:E",
  ];

  for (const legs of invalidInputs) {
    const response =
      legs === null
        ? await request(app).get(URL)
        : await request(app).get(URL).query({ legs });

    assert.equal(response.status, 400, String(legs));
    assert.equal(response.body.code, "INVALID_ROUTE_PATH_LEGS");
  }

  assert.equal(database.mock.callCount(), 0);
});

test("returns 404 when a route path is unavailable", async (t) => {
  t.mock.method(pool, "query", async () => ({ rows: [] }));

  const response = await request(app).get(URL).query({ legs: "trip1:A:B:1:2" });

  assert.equal(response.status, 404);
  assert.equal(response.body.code, "ROUTE_PATH_NOT_FOUND");
});

test("returns 500 when route path database lookup fails", async (t) => {
  t.mock.method(pool, "query", async () => {
    throw new Error("Database unavailable");
  });

  const originalError = console.error;
  t.mock.method(console, "error", () => {});

  const response = await request(app).get(URL).query({ legs: "trip1:A:B:1:2" });

  assert.equal(response.status, 500);
  assert.equal(response.body.code, "ROUTE_PATH_FAILED");
});
