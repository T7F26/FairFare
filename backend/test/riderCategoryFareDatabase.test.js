"use strict";

const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const test = require("node:test");
const { Pool } = require("pg");
const request = require("supertest");
const app = require("../src/index");
const appPool = require("../src/db");

const databaseUrl = process.env.FAIRFARE_FARES_TEST_DATABASE_URL;

test(
  "route search uses rider category IDs and agency discounts from PostgreSQL (#155)",
  {
    skip:
      !databaseUrl &&
      "Set FAIRFARE_FARES_TEST_DATABASE_URL for an isolated PostgreSQL test database.",
  },
  async (t) => {
    const url = new URL(databaseUrl);
    assert.ok(
      ["postgres:", "postgresql:"].includes(url.protocol) &&
        url.hostname === "127.0.0.1" &&
        url.port &&
        !url.search &&
        !url.hash &&
        /^\/fairfare_fares_test_[a-z0-9_]+$/.test(url.pathname),
      "Use a dedicated fairfare_fares_test_* database on a loopback PostgreSQL instance.",
    );
    const schema = `rider_category_fare_test_${randomUUID().replaceAll("-", "")}`;
    const connection = {
      connectionString: databaseUrl,
      connectionTimeoutMillis: 5000,
    };
    const control = new Pool(connection);
    const db = new Pool({ ...connection, options: `-c search_path=${schema}` });
    let schemaCreated = false;
    t.after(async () => {
      try {
        await db.end();
        if (schemaCreated) await control.query(`DROP SCHEMA ${schema} CASCADE`);
      } finally {
        await control.end();
      }
    });
    await control.query(`CREATE SCHEMA ${schema}`);
    schemaCreated = true;
    t.mock.method(appPool, "query", (...args) => db.query(...args));

    // Simulate an existing database whose ID sequence is already ahead of the fresh-install IDs.
    await db.query(`
    CREATE TABLE rider_categories (
      category_id SERIAL PRIMARY KEY,
      category_name VARCHAR(50) UNIQUE NOT NULL
    );
    ALTER SEQUENCE rider_categories_category_id_seq RESTART WITH 100;
  `);
    for (const file of [
      "agencies.sql",
      "initialsetup.sql",
      "route_fetch.sql",
    ]) {
      await db.query(
        await readFile(path.join(__dirname, "..", "scripts", file), "utf8"),
      );
    }

    await db.query(`
    INSERT INTO fares (fare_id, price, currency_type, payment_method, agency_id) VALUES
      ('ttc_adult_presto', 3.30, 'CAD', 0, 'ttc'), ('miway_adult_presto', 3.50, 'CAD', 0, 'miway');
    INSERT INTO agency_discounts (agency_id, category_id, discount_percentage)
    SELECT 'ttc', category_id, 0 FROM rider_categories WHERE category_name = 'Adult';
    INSERT INTO routes (route_id, agency_id, route_short_name) VALUES ('ttc_R', 'ttc', '1'), ('miway_R', 'miway', '10');
    INSERT INTO stops (stop_id, stop_name, stop_lat, stop_lon) VALUES
      ('start', 'Start', 43.65, -79.38), ('transfer', 'Transfer', 43.65, -79.47), ('end', 'End', 43.65, -79.56);
    INSERT INTO calendar_dates (service_id, date, exception_type) VALUES ('service', '2026-12-05', 1);
    INSERT INTO trips (trip_id, route_id, service_id) VALUES
      ('ttc_trip', 'ttc_R', 'service'), ('miway_trip', 'miway_R', 'service');
    INSERT INTO stop_times (trip_id, arrival_time, departure_time, stop_id, stop_sequence) VALUES
      ('ttc_trip', '08:05:00', '08:05:00', 'start', 1), ('ttc_trip', '08:25:00', '08:25:00', 'transfer', 2),
      ('miway_trip', '08:30:00', '08:30:00', 'transfer', 1), ('miway_trip', '08:55:00', '08:55:00', 'end', 2);
  `);

    const { body: categories } = await request(app)
      .get("/api/rider-categories")
      .expect(200);
    const byName = Object.fromEntries(
      categories.map((category) => [category.category_name, category]),
    );
    assert.deepEqual(Object.keys(byName).sort(), [
      "Adult",
      "Low-Income",
      "Post-Secondary Student",
      "Senior",
      "Student",
      "Youth",
    ]);
    assert.ok(
      categories.every(
        ({ category_id }) =>
          Number.isInteger(category_id) && category_id >= 100,
      ),
    );
    const { Adult: adult, Senior: senior, "Low-Income": lowIncome } = byName;
    assert.equal(senior.discounts.ttc, 31.82);
    assert.equal(senior.discounts.miway, 100);
    assert.equal(adult.discounts.ttc, 0);

    const ttcTrip = {
      start_lat: 43.65,
      start_lon: -79.38,
      end_lat: 43.65,
      end_lon: -79.47,
      departure_time: "08:00:00",
      travel_date: "2026-12-05",
    };
    const search = (body) => request(app).post("/api/search/routes").send(body);
    const {
      body: {
        routes: [adultRoute],
      },
    } = await search({ ...ttcTrip, category_id: adult.category_id }).expect(
      200,
    );
    assert.equal(adultRoute.total_fare, 3.3);
    assert.deepEqual(adultRoute.fare_breakdown, [
      { agency_id: "ttc", amount: 3.3, type: "agency" },
    ]);

    const {
      body: {
        routes: [seniorRoute],
      },
    } = await search({
      ...ttcTrip,
      category_id: String(senior.category_id),
    }).expect(200);
    assert.equal(seniorRoute.total_fare, 2.25);
    assert.deepEqual(seniorRoute.fare_breakdown, [
      ...adultRoute.fare_breakdown,
      {
        type: "discount",
        kind: "rider_category",
        category: "Senior",
        description: "Senior discount",
        amount: -1.05,
      },
    ]);
    const {
      body: {
        routes: [lowIncomeRoute],
      },
    } = await search({ ...ttcTrip, category_id: lowIncome.category_id }).expect(
      200,
    );
    assert.equal(lowIncomeRoute.total_fare, 2.1);
    const {
      body: {
        routes: [guestRoute],
      },
    } = await search(ttcTrip).expect(200);
    assert.deepEqual(guestRoute, adultRoute);
    for (const categoryId of [5, 2147483648]) {
      const { body: invalid } = await search({
        ...ttcTrip,
        category_id: categoryId,
      }).expect(400);
      assert.equal(invalid.code, "INVALID_CATEGORY");
    }

    const {
      body: {
        routes: [freeRoute],
      },
    } = await search({
      ...ttcTrip,
      start_lon: -79.47,
      end_lon: -79.56,
      category_id: senior.category_id,
    }).expect(200);
    assert.equal(freeRoute.agency_1, "miway");
    assert.equal(freeRoute.total_fare, 0);
    const {
      body: {
        routes: [transferRoute],
      },
    } = await search({
      ...ttcTrip,
      end_lon: -79.56,
      category_id: senior.category_id,
    }).expect(200);
    assert.equal(transferRoute.total_fare, 2.25);
    assert.deepEqual(transferRoute.fare_breakdown, [
      adultRoute.fare_breakdown[0],
      { type: "transfer", from_agency: "ttc", to_agency: "miway", amount: 0 },
      seniorRoute.fare_breakdown[1],
    ]);

    await t.test(
      "includes departures at and after the requested cutoff while excluding earlier trips",
      async () => {
        await db.query(`
      INSERT INTO trips (trip_id, route_id, service_id) VALUES ('ttc_later', 'ttc_R', 'service');
      INSERT INTO stop_times (trip_id, arrival_time, departure_time, stop_id, stop_sequence) VALUES
        ('ttc_later', '08:12:00', '08:12:00', 'start', 1),
        ('ttc_later', '08:32:00', '08:32:00', 'transfer', 2);
    `);

        const atCutoff = await search({
          ...ttcTrip,
          departure_time: "08:05:00",
        }).expect(200);
        assert.deepEqual(
          atCutoff.body.routes.map(({ depart_1 }) => depart_1).sort(),
          ["08:05:00", "08:12:00"],
        );

        const afterCutoff = await search({
          ...ttcTrip,
          departure_time: "08:05:01",
        }).expect(200);
        assert.deepEqual(
          afterCutoff.body.routes.map(({ depart_1 }) => depart_1),
          ["08:12:00"],
        );

        const afterLastDeparture = await search({
          ...ttcTrip,
          departure_time: "08:12:01",
        }).expect(404);
        assert.equal(afterLastDeparture.body.code, "NO_ROUTES_FOUND");
      },
    );
  },
);
