"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const pool = require("../src/db");
const app = require("../src/index");

// Unit tests for Select Payment Method: the search uses the rider's payment method for the fare.
// One TTC-to-MiWay route is mocked: TTC $3.30, then MiWay $3.50 twenty minutes later.

const ttcToMiway = {
  agency_1: "ttc",
  route_1: "2",
  depart_1: "08:00:00",
  arrive_1: "08:20:00",
  agency_2: "miway",
  route_2: "26",
  depart_2: "08:25:00",
  arrive_2: "08:50:00",
  transfer_stop: "Kipling Station",
  start_stop_name: "Islington Station",
  end_stop_name: "Square One",
};

const search = {
  start_lat: 43.645,
  start_lon: -79.524,
  end_lat: 43.593,
  end_lon: -79.642,
  departure_time: "08:00:00",
  travel_date: "2026-12-08",
};

function mockDatabase(t) {
  t.mock.method(pool, "query", async (sql) => {
    if (sql.includes("find_routes")) return { rows: [ttcToMiway] };
    if (sql.includes("FROM fares")) {
      return {
        rows: [
          {
            fare_id: "ttc_adult_presto",
            price: "3.30",
            payment_method: 1,
            agency_id: "ttc",
          },
          {
            fare_id: "miway_adult_presto",
            price: "3.50",
            payment_method: 1,
            agency_id: "miway",
          },
        ],
      };
    }
    return { rows: [] };
  });
}

async function searchWith(paymentMethod) {
  const body =
    paymentMethod === undefined
      ? search
      : { ...search, payment_method: paymentMethod };
  const res = await request(app).post("/api/search/routes").send(body);
  assert.equal(res.status, 200);
  return res.body.routes?.[0] ?? res.body[0];
}

test("PRESTO tap gets a free One Fare transfer from TTC to MiWay", async (t) => {
  mockDatabase(t);
  const route = await searchWith("presto");
  assert.equal(route.total_fare, 3.3);
  const transfer = route.fare_breakdown.find(
    (line) => line.type === "transfer",
  );
  assert.equal(transfer.amount, 0);
});

test("debit/credit tap also gets the free transfer", async (t) => {
  mockDatabase(t);
  const route = await searchWith("debit");
  assert.equal(route.total_fare, 3.3);
});

test("cash charges the transfer, so the total goes up", async (t) => {
  mockDatabase(t);
  const route = await searchWith("cash");
  assert.equal(route.total_fare, 6.8);
  const transfer = route.fare_breakdown.find(
    (line) => line.type === "transfer",
  );
  assert.equal(transfer.amount, 3.5);
});

test("a search without a payment method is priced as PRESTO tap", async (t) => {
  mockDatabase(t);
  const route = await searchWith(undefined);
  assert.equal(route.total_fare, 3.3);
});

test("the payment method is not case sensitive", async (t) => {
  mockDatabase(t);
  const route = await searchWith("CASH");
  assert.equal(route.total_fare, 6.8);
});
