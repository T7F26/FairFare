"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { markCheapestRoutes } = require("../src/routeFare");

// Unit tests for Cheapest Route Marked: which routes get is_cheapest.

const route = (route_1, depart_1, total_fare, extra = {}) => ({
  agency_1: "ttc",
  route_1,
  depart_1,
  total_fare,
  ...extra,
});

const cheapestNames = (routes) =>
  markCheapestRoutes(routes)
    .filter((r) => r.is_cheapest)
    .map((r) => `${r.route_1} ${r.depart_1}`);

test("only one route is marked when one route has the lowest fare", () => {
  assert.deepEqual(
    cheapestNames([route("2", "08:00:00", 3.3), route("LW", "08:05:00", 3.71)]),
    ["2 08:00:00"],
  );
});

test("the same route at several departure times is marked once, on its earliest departure", () => {
  const routes = [
    route("76", "08:10:00", 3.3, { agency_2: "ttc", route_2: "2" }),
    route("76", "08:02:14", 3.3, { agency_2: "ttc", route_2: "2" }),
    route("76", "08:20:00", 3.3, { agency_2: "ttc", route_2: "2" }),
    route("LW", "08:02:00", 3.71),
  ];
  assert.deepEqual(cheapestNames(routes), ["76 08:02:14"]);
});

test("two different routes with the same lowest fare are both marked", () => {
  const routes = [
    route("LW", "08:15:00", 3.71, { agency_1: "gotransit" }),
    route("LW", "08:30:00", 3.71, { agency_1: "gotransit" }),
    route("56", "08:10:00", 3.71, {
      agency_1: "gotransit",
      agency_2: "ttc",
      route_2: "1",
    }),
  ];
  assert.deepEqual(cheapestNames(routes), ["LW 08:15:00", "56 08:10:00"]);
});

test("routes without a fare are never marked", () => {
  assert.deepEqual(
    cheapestNames([route("2", "08:00:00", null), route("1", "08:05:00", 3.3)]),
    ["1 08:05:00"],
  );
  assert.deepEqual(cheapestNames([route("2", "08:00:00", null)]), []);
});

test("fares are compared in cents", () => {
  assert.deepEqual(
    cheapestNames([
      route("2", "08:00:00", 3.3),
      route("1", "08:05:00", "3.30"),
    ]),
    ["2 08:00:00", "1 08:05:00"],
  );
});

test("every route keeps an is_cheapest value", () => {
  const marked = markCheapestRoutes([
    route("2", "08:00:00", 3.3),
    route("LW", "08:05:00", 3.71),
  ]);
  assert.deepEqual(
    marked.map((r) => r.is_cheapest),
    [true, false],
  );
});
