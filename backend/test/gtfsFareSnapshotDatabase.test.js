"use strict";

const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { buffer } = require("node:stream/consumers");
const test = require("node:test");
const { Pool } = require("pg");
const request = require("supertest");
const { ZipFile } = require("yazl");
const app = require("../src/index");
const appPool = require("../src/db");

const databaseUrl = process.env.FAIRFARE_FARES_TEST_DATABASE_URL;
const changesPath = "/api/admin/fare-changes";
const publishSchedulePath = "/api/admin/schedules/publish";
const databaseTestOptions = {
  skip:
    !databaseUrl &&
    "Set FAIRFARE_FARES_TEST_DATABASE_URL to an isolated loopback test database.",
};
const importScripts = [
  "pending_import.sql",
  "load_gtfs_records.sql",
  "compare_new_fares.sql",
  "publish_fare_changes.sql",
  "delete_staged_fare.sql",
];

function scheduleZip(label, fileOverrides) {
  const files = {
    "agency.txt":
      "agency_id,agency_name,agency_url,agency_timezone\nmiway,MiWay,https://example.test,America/Toronto\n",
    "stops.txt":
      "stop_id,stop_name,stop_lat,stop_lon\nS1,Central,43.6,-79.6\nS2,Park,43.7,-79.7\n",
    "routes.txt":
      "route_id,agency_id,route_short_name,route_type\nR1,miway," +
      label +
      ",3\n",
    "trips.txt": "route_id,service_id,trip_id\nR1,WK,T1\n",
    "stop_times.txt":
      "trip_id,arrival_time,departure_time,stop_id,stop_sequence\nT1,08:00:00,08:00:00,S1,1\nT1,08:20:00,08:20:00,S2,2\n",
    "calendar_dates.txt": "service_id,date,exception_type\nWK,20261130,1\n",
    ...fileOverrides,
  };
  const zip = new ZipFile();
  for (const [name, text] of Object.entries(files))
    zip.addBuffer(Buffer.from(text), name);
  const contents = buffer(zip.outputStream);
  zip.end();
  return contents;
}

async function openIsolatedDatabase(t) {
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
  const schema = "fare_test_" + randomUUID().replaceAll("-", "");
  const connection = {
    connectionString: databaseUrl,
    connectionTimeoutMillis: 5000,
  };
  const control = new Pool(connection);
  const db = new Pool({ ...connection, options: "-c search_path=" + schema });
  let schemaCreated = false;
  t.after(async () => {
    try {
      await db.end();
      if (schemaCreated)
        await control.query("DROP SCHEMA " + schema + " CASCADE");
    } finally {
      await control.end();
    }
  });
  await control.query("CREATE SCHEMA " + schema);
  schemaCreated = true;
  t.mock.method(appPool, "connect", () => db.connect());
  t.mock.method(appPool, "query", (...args) => db.query(...args));

  async function applyScript(file) {
    await db.query(
      await readFile(path.join(__dirname, "..", "scripts", file), "utf8"),
    );
  }

  return { db, applyScript };
}

test(
  "GTFS fare safety from uploaded ZIP through direct SQL publication",
  databaseTestOptions,
  async (t) => {
    const { db, applyScript } = await openIsolatedDatabase(t);
    async function rows(sql, values) {
      return (await db.query(sql, values)).rows;
    }
    async function published() {
      return {
        fares: await rows("SELECT * FROM fares ORDER BY fare_id"),
        rules: await rows("SELECT * FROM fare_rules ORDER BY rule_id"),
      };
    }
    async function directPublishMustFail(agencyId) {
      await assert.rejects(db.query("SELECT publish_changes($1)", [agencyId]), {
        code: "P0001",
        message: "No approved changes to publish",
      });
    }

    for (const file of [
      "agencies.sql",
      "initialsetup.sql",
      "load_gtfs_records.sql",
      "fare_change_statuses.sql",
    ]) {
      await applyScript(file);
    }
    // Start with the previous pending_import table and an already approved removal.
    await db.query(`
    CREATE TABLE pending_import (
      id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      agency_id VARCHAR(100) NOT NULL REFERENCES agencies(agency_id),
      uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    INSERT INTO pending_import (agency_id) VALUES ('miway');
    INSERT INTO fares (fare_id, price, currency_type, payment_method, agency_id) VALUES
      ('miway_keep', 3, 'CAD', 0, 'miway'), ('miway_retire', 4, 'CAD', 0, 'miway'),
      ('miway_stale', 5, 'CAD', 0, 'miway'), ('ttc_other', 6, 'CAD', 0, 'ttc');
    INSERT INTO fare_rules (fare_id, origin_id) SELECT fare_id, 'fixture-zone' FROM fares;
    INSERT INTO fare_change_statuses (agency_id, fare_id, status) VALUES ('miway', 'miway_retire', 'approved');
  `);
    const migration = await Promise.all(
      importScripts.map((file) =>
        readFile(path.join(__dirname, "..", "scripts", file), "utf8"),
      ),
    );
    // Exercise the documented upgrade transaction and confirm it can be reapplied.
    await db.query(migration.join("\n"));
    const {
      rows: [previousImport],
    } = await db.query("SELECT import_id FROM pending_import");
    await db.query(migration.join("\n"));
    assert.deepEqual(
      (await db.query("SELECT import_id FROM pending_import")).rows,
      [previousImport],
    );
    const before = await published();
    assert.match(previousImport.import_id, /^[a-f0-9-]{36}$/);
    assert.equal(before.fares.length, 4);
    assert.equal(before.rules.length, 4);
    assert.deepEqual(
      await rows("SELECT fare_snapshot_complete FROM pending_import"),
      [{ fare_snapshot_complete: false }],
    );
    await directPublishMustFail("miway");

    // Replace an older verified import. Neither its evidence nor its approvals can carry forward.
    await db.query(`
    UPDATE pending_import SET fare_snapshot_complete = true;
    INSERT INTO stage_fares (fare_id, price, currency_type, payment_method) VALUES ('keep', '3', 'CAD', '0')
  `);
    for (const [kind, fareFiles] of [
      ["missing", {}],
      [
        "empty",
        { "fare_attributes.txt": "", "fare_rules.txt": "fare_id,route_id\n" },
      ],
      [
        "unparsed-v1",
        {
          "fare_attributes.txt":
            "fare_id,price,currency_type,payment_method,transfers\nkeep,1.50,CAD,0,0\n",
          "fare_rules.txt": "fare_id,route_id\nkeep,R1\n",
        },
      ],
      [
        "unsupported-v2",
        {
          "fare_products.txt":
            "fare_product_id,amount,currency\nkeep,1.50,CAD\n",
        },
      ],
    ]) {
      await t.test(
        kind + " fare data preserves the published rows and rules",
        async () => {
          const upload = await request(app)
            .post("/api/admin/import")
            .field("agency", "miway")
            .attach("file", await scheduleZip(kind, fareFiles), "schedule.zip")
            .expect(200);
          assert.equal(upload.body.fareSnapshotComplete, false);
          assert.equal(upload.body.recordsImported, 7);
          assert.deepEqual(
            await rows("SELECT route_short_name FROM stage_routes"),
            [{ route_short_name: kind }],
          );
          assert.deepEqual(await rows("SELECT * FROM stage_fares"), []);
          assert.deepEqual(
            await rows(
              "SELECT * FROM fare_change_statuses WHERE agency_id = 'miway'",
            ),
            [],
          );

          const review = await request(app).get(changesPath).expect(200);
          assert.equal(review.body.agencyId, "miway");
          assert.equal(review.body.fareSnapshotComplete, false);
          assert.deepEqual(review.body.changes, []);
          assert.deepEqual(
            await rows("SELECT * FROM compare_fares('miway')"),
            [],
          );
          const approval = await request(app)
            .patch(changesPath + "/miway_retire/status")
            .send({ status: "approved" })
            .expect(404);
          assert.equal(approval.body.code, "FARE_NOT_FOUND");

          // Even manually inserted approvals and nonempty staging cannot authorize a snapshot.
          await db.query(`
        INSERT INTO fare_change_statuses (agency_id, fare_id, status) VALUES ('miway', 'miway_retire', 'approved');
        INSERT INTO stage_fares (fare_id, price, currency_type, payment_method) VALUES ('keep', '9', 'CAD', '0')
      `);
          assert.deepEqual(
            await rows("SELECT * FROM compare_fares('miway')"),
            [],
          );
          const failure = await request(app)
            .post(changesPath + "/publish")
            .expect(400);
          assert.equal(failure.body.code, "NO_APPROVED_CHANGES");
          await directPublishMustFail("miway");
          assert.deepEqual(await published(), before);
          assert.deepEqual(
            await rows("SELECT fare_snapshot_complete FROM pending_import"),
            [{ fare_snapshot_complete: false }],
          );
        },
      );
    }

    await t.test(
      "manually removing a staged fare invalidates its snapshot",
      async () => {
        await db.query(`
      TRUNCATE stage_fares;
      UPDATE pending_import SET fare_snapshot_complete = true;
      INSERT INTO stage_fares (fare_id, price) VALUES ('extra', '2'), ('keep', '3');
      SELECT delete_staged_fare('ttc', 'ttc_keep');
      SELECT delete_staged_fare('miway', 'miway_missing');
    `);
        assert.deepEqual(
          await rows("SELECT fare_snapshot_complete FROM pending_import"),
          [{ fare_snapshot_complete: true }],
        );
        await db.query("SELECT delete_staged_fare('miway', 'miway_keep')");
        assert.deepEqual(await rows("SELECT fare_id FROM stage_fares"), [
          { fare_id: "extra" },
        ]);
        assert.deepEqual(
          await rows("SELECT fare_snapshot_complete FROM pending_import"),
          [{ fare_snapshot_complete: false }],
        );
        assert.deepEqual(
          await rows("SELECT * FROM compare_fares('miway')"),
          [],
        );
        await directPublishMustFail("miway");
        assert.deepEqual(await published(), before);
      },
    );

    await t.test(
      "direct schedule processing cannot publish residual fare rows or rules",
      async () => {
        await assert.rejects(db.query("SELECT process_gtfs_records('ttc')"), {
          code: "P0001",
          message: "Staged schedule belongs to another agency",
        });
        await db.query(`
      INSERT INTO stage_fares (fare_id, price) VALUES ('keep', 'invalid-price');
      INSERT INTO stage_fare_rules (fare_id, origin_id) VALUES ('keep', 'unverified-zone');
      SELECT process_gtfs_records('miway');
    `);
        assert.deepEqual(await rows("SELECT route_id FROM routes"), [
          { route_id: "miway_R1" },
        ]);
        assert.deepEqual(await published(), before);
        await directPublishMustFail("miway");
      },
    );

    await t.test(
      "a verified snapshot publishes only current approved differences for its agency",
      async () => {
        // Simulate a trusted fare-aware producer; the schedule-only HTTP importer cannot set this flag.
        await db.query(`
      TRUNCATE stage_fares, stage_fare_rules, fare_change_statuses;
      UPDATE pending_import SET fare_snapshot_complete = true, uploaded_at = NOW();
      INSERT INTO fare_change_statuses (agency_id, fare_id, status, updated_at)
        VALUES ('miway', 'miway_stale', 'approved', NOW() - INTERVAL '1 day');
    `);
        // Fail closed when the unlogged staging rows have been lost.
        assert.deepEqual(
          await rows("SELECT * FROM compare_fares('miway')"),
          [],
        );
        await directPublishMustFail("miway");
        await db.query(`
      INSERT INTO stage_fares (fare_id, price, currency_type, payment_method)
        VALUES ('keep', '3.50', 'CAD', '0'), ('new', '2.00', 'CAD', '0');
      INSERT INTO stage_routes (route_id, route_short_name, route_type) VALUES ('R2', 'route-2', '3');
      INSERT INTO stage_fare_rules (fare_id, route_id, origin_id) VALUES ('new', 'R2', 'new-zone');
      INSERT INTO fare_change_statuses (agency_id, fare_id, status) VALUES ('ttc', 'ttc_other', 'approved');
    `);
        assert.deepEqual(await rows("SELECT * FROM compare_fares('ttc')"), []);
        await directPublishMustFail("ttc");
        const review = await request(app).get(changesPath).expect(200);
        assert.equal(review.body.fareSnapshotComplete, true);
        assert.deepEqual(
          review.body.changes.map(({ fare_id, changed_type, status }) => [
            fare_id,
            changed_type,
            status,
          ]),
          [
            ["miway_keep", "Price changed", "waiting"],
            ["miway_new", "New fare", "waiting"],
            ["miway_retire", "Fare removed", "waiting"],
            ["miway_stale", "Fare removed", "waiting"],
          ],
        );
        for (const id of ["miway_keep", "miway_new", "miway_retire"]) {
          await request(app)
            .patch(changesPath + "/" + id + "/status")
            .send({ status: "approved" })
            .expect(200);
        }
        assert.deepEqual(await published(), before);

        // The old approval cannot resolve the fourth change in this import.
        const blocked = await request(app)
          .post(changesPath + "/publish")
          .expect(400);
        assert.equal(blocked.body.code, "NO_APPROVED_CHANGES");
        await directPublishMustFail("miway");
        assert.deepEqual(await published(), before);
        assert.deepEqual(
          await rows("SELECT fare_id FROM stage_fares ORDER BY fare_id"),
          [{ fare_id: "keep" }, { fare_id: "new" }],
        );
        const rejected = await saveTestFareStatus("miway_stale", {
          status: "rejected",
          reason: "Keep the existing fare",
        }).expect(200);
        assert.equal(rejected.body.allApproved, true);

        const result = await request(app)
          .post(changesPath + "/publish")
          .expect(200);
        assert.equal(result.body.published_count, 3);
        const after = await published();
        assert.deepEqual(
          after.fares.map(({ fare_id, price }) => [fare_id, price]),
          [
            ["miway_keep", "3.50"],
            ["miway_new", "2.00"],
            ["miway_stale", "5.00"],
            ["ttc_other", "6.00"],
          ],
        );
        assert.deepEqual(
          after.rules.filter((rule) => rule.fare_id !== "miway_new"),
          before.rules.filter((rule) => rule.fare_id !== "miway_retire"),
        );
        assert.deepEqual(
          after.rules
            .filter((rule) => rule.fare_id === "miway_new")
            .map(({ route_id, origin_id }) => [route_id, origin_id]),
          [["miway_R2", "new-zone"]],
        );
        assert.deepEqual(await rows("SELECT * FROM pending_import"), []);
        await directPublishMustFail("miway");
      },
    );
  },
);

const oldSchedule = {
  "stops.txt":
    "stop_id,stop_name,stop_lat,stop_lon\nS1,Central,43.6,-79.6\nS2,Park,43.7,-79.7\nS3,Middle,43.65,-79.65\n",
  "trips.txt":
    "route_id,service_id,trip_id,trip_headsign,shape_id\nR1,WK,T1,Park Express,SH\n",
  "stop_times.txt":
    "trip_id,arrival_time,departure_time,stop_id,stop_sequence\nT1,08:00:00,08:00:00,S1,1\nT1,08:10:00,08:10:00,S3,2\nT1,08:20:00,08:20:00,S2,3\n",
  "shapes.txt":
    "shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\nSH,43.6,-79.6,1\nSH,43.65,-79.65,2\nSH,43.7,-79.7,3\n",
  "calendar.txt":
    "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,0,0,0,0,0,20261130,20261201\n",
  "calendar_dates.txt":
    "service_id,date,exception_type\nWK,20261203,1\nWK,20261208,1\n",
};

const updatedSchedule = {
  ...oldSchedule,
  "stops.txt":
    "stop_id,stop_name,stop_lat,stop_lon\nS1,Central Updated,43.6,-79.6\nS2,Park,43.7,-79.7\n",
  "trips.txt":
    "route_id,service_id,trip_id,trip_headsign,shape_id\nR1,WK,T1,Park Direct,SH\n",
  "stop_times.txt":
    "trip_id,arrival_time,departure_time,stop_id,stop_sequence\nT1,09:10:00,09:10:00,S1,1\nT1,09:30:00,09:30:00,S2,3\n",
  "shapes.txt":
    "shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\nSH,43.6,-79.6,1\nSH,43.71,-79.71,3\n",
  "calendar.txt":
    "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,0,0,0,0,0,20261207,20261208\n",
  "calendar_dates.txt": "service_id,date,exception_type\nWK,20261208,2\n",
};

test(
  "schedule-only GTFS publication protects fares and makes refreshed service searchable",
  databaseTestOptions,
  async (t) => {
    const { db, applyScript } = await openIsolatedDatabase(t);
    for (const file of [
      "agencies.sql",
      "initialsetup.sql",
      "fare_change_statuses.sql",
      ...importScripts,
      "route_fetch.sql",
    ]) {
      await applyScript(file);
    }

    // Both agencies use the same feed-local IDs. MiWay's existing rule references the route we will refresh.
    await db.query(`
    INSERT INTO routes (route_id, agency_id, route_short_name, route_type) VALUES
      ('miway_R1', 'miway', 'Old route', 3), ('ttc_R1', 'ttc', 'TTC route', 3);
    INSERT INTO fares (fare_id, price, currency_type, payment_method, agency_id) VALUES
      ('miway_keep', 3.25, 'CAD', 0, 'miway'), ('ttc_keep', 3.50, 'CAD', 0, 'ttc');
    INSERT INTO fare_rules (fare_id, route_id, origin_id, destination_id) VALUES
      ('miway_keep', 'miway_R1', 'miway_zone1', 'miway_zone2'),
      ('ttc_keep', 'ttc_R1', 'ttc_zone1', 'ttc_zone2');
    INSERT INTO stops (stop_id, stop_name, stop_lat, stop_lon) VALUES
      ('ttc_S1', 'TTC stop 1', 43.75, -79.4), ('ttc_S2', 'TTC stop 2', 43.76, -79.41);
    INSERT INTO trips (trip_id, route_id, service_id, shape_id) VALUES ('ttc_T1', 'ttc_R1', 'ttc_WK', 'ttc_SH');
    INSERT INTO stop_times (trip_id, arrival_time, departure_time, stop_id, stop_sequence) VALUES
      ('ttc_T1', '08:00:00', '08:00:00', 'ttc_S1', 1), ('ttc_T1', '08:20:00', '08:20:00', 'ttc_S2', 3);
    INSERT INTO shapes (shape_id, shape_pt_lat, shape_pt_lon, shape_pt_sequence) VALUES
      ('ttc_SH', 43.75, -79.4, 1), ('ttc_SH', 43.76, -79.41, 3);
    INSERT INTO calendar (service_id, monday, start_date, end_date) VALUES
      ('ttc_WK', 1, '2026-11-02', '2026-11-02');
    INSERT INTO calendar_dates (service_id, date, exception_type) VALUES ('ttc_WK', '2026-11-03', 1);
  `);

    const scheduleTables = {
      stops: "stop_id",
      routes: "route_id",
      trips: "trip_id",
      stop_times: "trip_id, stop_sequence",
      shapes: "shape_id, shape_pt_sequence",
      calendar: "service_id",
      calendar_dates: "service_id, date",
    };
    async function rows(sql) {
      return (await db.query(sql)).rows;
    }
    async function snapshot(tableKeys, agency = null) {
      return Object.fromEntries(
        await Promise.all(
          Object.entries(tableKeys).map(async ([table, keys]) => {
            const id = keys.split(",")[0];
            const filter = agency
              ? ` WHERE left(${id}, length($1) + 1) = $1 || '_'`
              : "";
            const { rows } = await db.query(
              `SELECT * FROM ${table}${filter} ORDER BY ${keys}`,
              agency ? [agency] : [],
            );
            return [table, rows];
          }),
        ),
      );
    }
    async function stage(label, files, agency = "miway") {
      const upload = await request(app)
        .post("/api/admin/import")
        .field("agency", agency)
        .attach("file", await scheduleZip(label, files), "schedule.zip")
        .expect(200);
      assert.equal(upload.body.fareSnapshotComplete, false);
      const { body } = await request(app).get(changesPath).expect(200);
      assert.equal(body.agencyId, agency);
      assert.deepEqual(body.changes, []);
      assert.match(body.scheduleImportId, /^[a-f0-9-]{36}$/);
      return body.scheduleImportId;
    }
    function publish(importId) {
      return request(app).post(publishSchedulePath).send({ importId });
    }
    function runSearch(date, departure) {
      return request(app).post("/api/search/routes").send({
        start_lat: 43.6,
        start_lon: -79.6,
        end_lat: 43.7,
        end_lon: -79.7,
        travel_date: date,
        departure_time: departure,
      });
    }

    const fareTables = { fares: "fare_id", fare_rules: "rule_id" };
    const beforeFares = await snapshot(fareTables);
    assert.equal(beforeFares.fares.length, 2);
    assert.equal(beforeFares.fare_rules.length, 2);
    const beforeTtc = await snapshot(scheduleTables, "ttc");

    await t.test(
      "upload stages a schedule and publishes it once without losing any fares or rules",
      async () => {
        const importId = await stage("380", oldSchedule);
        assert.deepEqual(
          await rows("SELECT route_short_name FROM stage_routes"),
          [{ route_short_name: "380" }],
        );
        assert.equal((await rows("SELECT * FROM stage_shapes")).length, 3);
        assert.deepEqual(await rows("SELECT * FROM stage_fares"), []);
        await runSearch("2026-11-30", "07:55:00").expect(404);

        const responses = await Promise.all([
          publish(importId),
          publish(importId),
        ]);
        assert.deepEqual(
          responses.map(({ status }) => status).sort(),
          [200, 404],
        );
        assert.deepEqual(responses.find(({ status }) => status === 200).body, {
          status: "published",
          agencyId: "miway",
        });
        await publish(importId).expect(404);
        const live = await snapshot(scheduleTables, "miway");
        assert.deepEqual(
          Object.values(live).map((table) => table.length),
          [3, 1, 1, 3, 3, 1, 2],
        );
        for (const table of Object.keys(scheduleTables)) {
          assert.deepEqual(
            await rows(`SELECT * FROM stage_${table}`),
            [],
            table,
          );
        }
        assert.deepEqual(await rows("SELECT * FROM pending_import"), []);
        assert.deepEqual(await snapshot(fareTables), beforeFares);
        assert.deepEqual(await snapshot(scheduleTables, "ttc"), beforeTtc);
        const search = await runSearch("2026-11-30", "07:55:00").expect(200);
        assert.ok(
          search.body.routes.some(
            (route) =>
              route.agency_1 === "miway" &&
              route.route_1 === "380" &&
              route.depart_1 === "08:00:00" &&
              route.end_stop_name === "Park",
          ),
        );
      },
    );

    await t.test(
      "a stale token cannot publish a replacement, and a fresh token refreshes matching schedules",
      async () => {
        await db.query(`
      INSERT INTO routes (route_id, agency_id, route_short_name) VALUES ('miway_unlisted', 'miway', 'Preserved route');
      INSERT INTO trips (trip_id, route_id, service_id) VALUES ('miway_unlisted', 'miway_unlisted', 'miway_old');
    `);
        const crossAgencyStale = await stage("replaced", oldSchedule);
        await stage(
          "TTC pending",
          {
            ...oldSchedule,
            "agency.txt":
              "agency_id,agency_name,agency_url,agency_timezone\nttc,TTC,https://example.test,America/Toronto\n",
            "routes.txt":
              "route_id,agency_id,route_short_name,route_type\nR1,ttc,TTC pending,3\n",
          },
          "ttc",
        );
        await publish(crossAgencyStale).expect(409);
        assert.deepEqual(
          await rows("SELECT route_short_name FROM stage_routes"),
          [{ route_short_name: "TTC pending" }],
        );
        assert.deepEqual(await snapshot(scheduleTables, "ttc"), beforeTtc);

        const stale = await stage("expired", oldSchedule);
        const current = await stage("381", updatedSchedule);
        assert.notEqual(stale, current);
        await publish(stale).expect(409);
        assert.deepEqual(
          await rows("SELECT route_short_name FROM stage_routes"),
          [{ route_short_name: "381" }],
        );
        await runSearch("2026-12-07", "09:00:00").expect(404);

        await publish(current).expect(200);
        const live = await snapshot(scheduleTables, "miway");
        assert.equal(live.routes[0].route_short_name, "381");
        assert.equal(
          live.routes.find((route) => route.route_id === "miway_unlisted")
            .route_short_name,
          "Preserved route",
        );
        assert.equal(
          live.stops.find((stop) => stop.stop_id === "miway_S1").stop_name,
          "Central Updated",
        );
        assert.ok(live.stops.some((stop) => stop.stop_id === "miway_S3"));
        assert.equal(live.trips[0].trip_headsign, "Park Direct");
        assert.ok(live.trips.some((trip) => trip.trip_id === "miway_unlisted"));
        assert.deepEqual(
          live.stop_times.map(({ stop_sequence, departure_time }) => [
            stop_sequence,
            departure_time,
          ]),
          [
            [1, "09:10:00"],
            [3, "09:30:00"],
          ],
        );
        assert.deepEqual(
          live.shapes.map(({ shape_pt_sequence }) => shape_pt_sequence),
          [1, 3],
        );
        assert.deepEqual(
          await rows(
            "SELECT start_date::text FROM calendar WHERE service_id = 'miway_WK'",
          ),
          [{ start_date: "2026-12-07" }],
        );
        assert.deepEqual(
          await rows(
            "SELECT date::text, exception_type FROM calendar_dates WHERE service_id = 'miway_WK'",
          ),
          [{ date: "2026-12-08", exception_type: 2 }],
        );
        assert.deepEqual(await snapshot(fareTables), beforeFares);
        assert.deepEqual(await snapshot(scheduleTables, "ttc"), beforeTtc);
        await runSearch("2026-12-03", "09:00:00").expect(404);
        await runSearch("2026-12-08", "09:00:00").expect(404);
        const search = await runSearch("2026-12-07", "09:00:00").expect(200);
        assert.ok(
          search.body.routes.some(
            (route) =>
              route.agency_1 === "miway" &&
              route.route_1 === "381" &&
              route.depart_1 === "09:10:00" &&
              route.start_stop_name === "Central Updated",
          ),
        );
      },
    );

    await t.test(
      "an import with unusable staging or a verified fare snapshot is ineligible",
      async () => {
        const importId = await stage("pending", oldSchedule);
        await db.query(`
      UPDATE pending_import SET fare_snapshot_complete = true;
      INSERT INTO stage_fares (fare_id, price) VALUES ('keep', '4.00');
    `);
        let review = await request(app).get(changesPath).expect(200);
        assert.equal(review.body.scheduleImportId, null);
        await publish(importId).expect(409);
        await db.query(
          "UPDATE pending_import SET fare_snapshot_complete = false; TRUNCATE stage_stop_times;",
        );
        review = await request(app).get(changesPath).expect(200);
        assert.equal(review.body.scheduleImportId, null);
        await publish(importId).expect(409);
        assert.deepEqual(await rows("SELECT import_id FROM pending_import"), [
          { import_id: importId },
        ]);
        assert.deepEqual(await snapshot(fareTables), beforeFares);
      },
    );

    await t.test(
      "a failure after schedule writes rolls back live updates and staging cleanup",
      async () => {
        const importId = await stage("retry", updatedSchedule);
        const liveBefore = await snapshot(scheduleTables);
        await db.query(`
      CREATE FUNCTION reject_pending_cleanup() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'Test rejects pending import cleanup';
      END;
      $$;
      CREATE TRIGGER reject_pending_cleanup BEFORE DELETE ON pending_import
        FOR EACH ROW EXECUTE FUNCTION reject_pending_cleanup();
    `);
        const stagedBefore = await rows("SELECT * FROM stage_routes");
        await publish(importId).expect(500);
        assert.deepEqual(await snapshot(scheduleTables), liveBefore);
        assert.deepEqual(await snapshot(fareTables), beforeFares);
        assert.deepEqual(
          await rows("SELECT * FROM stage_routes"),
          stagedBefore,
        );
        assert.deepEqual(await rows("SELECT import_id FROM pending_import"), [
          { import_id: importId },
        ]);
        await db.query("DROP TRIGGER reject_pending_cleanup ON pending_import");
        await publish(importId).expect(200);
        assert.deepEqual(await snapshot(fareTables), beforeFares);
      },
    );
  },
);

async function stageFareRejectionFixture(t) {
  const { db, applyScript } = await openIsolatedDatabase(t);
  for (const file of [
    "agencies.sql",
    "initialsetup.sql",
    "fare_change_statuses.sql",
    ...importScripts,
  ]) {
    await applyScript(file);
  }

  // A trusted fare producer has verified this snapshot; the ZIP importer remains schedule-only.
  await db.query(`
    INSERT INTO routes (route_id, agency_id, route_short_name, route_type)
      VALUES ('miway_R0', 'miway', 'Existing route', 3);
    INSERT INTO fares (fare_id, price, currency_type, payment_method, agency_id) VALUES
      ('miway_apply', 3.00, 'CAD', 0, 'miway'), ('miway_price', 4.00, 'CAD', 0, 'miway'),
      ('miway_remove', 5.00, 'CAD', 0, 'miway'), ('ttc_other', 6.00, 'CAD', 0, 'ttc');
    INSERT INTO fare_rules (fare_id, route_id, origin_id)
      SELECT fare_id, CASE WHEN agency_id = 'miway' THEN 'miway_R0' END, 'live-zone' FROM fares;
    INSERT INTO pending_import (agency_id, fare_snapshot_complete) VALUES ('miway', true);
    INSERT INTO stage_routes (route_id, route_short_name, route_type) VALUES ('R1', 'Staged route', '3');
    INSERT INTO stage_fares (fare_id, price, currency_type, payment_method) VALUES
      ('apply', '3.50', 'CAD', '0'), ('price', '9.50', 'CAD', '0'), ('new', '2.00', 'CAD', '0');
    INSERT INTO stage_fare_rules (fare_id, route_id, origin_id) VALUES
      ('price', 'R1', 'proposed-price-zone'), ('new', 'R1', 'proposed-new-zone');
  `);

  async function rows(sql) {
    return (await db.query(sql)).rows;
  }

  async function published() {
    return {
      fares: await rows("SELECT * FROM fares ORDER BY fare_id"),
      rules: await rows("SELECT * FROM fare_rules ORDER BY rule_id"),
    };
  }

  return { db, rows, published };
}

function saveTestFareStatus(fareId, body) {
  return request(app)
    .patch(changesPath + "/" + fareId + "/status")
    .send(body);
}

test(
  "rejecting a fare requires a reason, persists it for that fare, and clears it on undo",
  databaseTestOptions,
  async (t) => {
    const { rows, published } = await stageFareRejectionFixture(t);
    const before = await published();

    for (const payload of [{}, { reason: "" }, { reason: " \t\n " }]) {
      const invalid = await saveTestFareStatus("miway_price", {
        status: "rejected",
        ...payload,
      }).expect(400);
      assert.equal(invalid.body.code, "REJECTION_REASON_REQUIRED");
    }
    assert.equal(appPool.connect.mock.callCount(), 0);
    assert.deepEqual(await rows("SELECT * FROM fare_change_statuses"), []);
    assert.deepEqual(await published(), before);

    const rejection = await saveTestFareStatus("miway_price", {
      status: "rejected",
      reason: "  Price was not verified  ",
    }).expect(200);
    assert.equal(rejection.body.reason, "Price was not verified");
    assert.deepEqual(
      await rows(
        "SELECT agency_id, fare_id, status, reason FROM fare_change_statuses",
      ),
      [
        {
          agency_id: "miway",
          fare_id: "miway_price",
          status: "rejected",
          reason: "Price was not verified",
        },
      ],
    );
    const review = await request(app).get(changesPath).expect(200);
    assert.deepEqual(
      review.body.changes.map(({ fare_id, status, reason }) => [
        fare_id,
        status,
        reason,
      ]),
      [
        ["miway_apply", "waiting", undefined],
        ["miway_new", "waiting", undefined],
        ["miway_price", "rejected", "Price was not verified"],
        ["miway_remove", "waiting", undefined],
      ],
    );

    await saveTestFareStatus("miway_price", { status: "waiting" }).expect(200);
    assert.deepEqual(
      await rows("SELECT fare_id, status, reason FROM fare_change_statuses"),
      [{ fare_id: "miway_price", status: "waiting", reason: null }],
    );
    const afterUndo = await request(app).get(changesPath).expect(200);
    const reverted = afterUndo.body.changes.find(
      ({ fare_id }) => fare_id === "miway_price",
    );
    assert.equal(reverted.status, "waiting");
    assert.equal(Object.hasOwn(reverted, "reason"), false);
    assert.deepEqual(await published(), before);
  },
);

test(
  "publishing a mixed review changes only the approved fare and preserves rejected fares and rules",
  databaseTestOptions,
  async (t) => {
    const { rows, published } = await stageFareRejectionFixture(t);
    const before = await published();

    await saveTestFareStatus("miway_apply", { status: "approved" }).expect(200);
    for (const fareId of ["miway_price", "miway_remove", "miway_new"]) {
      await saveTestFareStatus(fareId, {
        status: "rejected",
        reason: "Keep published fares",
      }).expect(200);
    }
    assert.deepEqual(await published(), before);

    const result = await request(app)
      .post(changesPath + "/publish")
      .expect(200);
    assert.equal(result.body.published_count, 1);
    const after = await published();
    assert.deepEqual(
      after.fares,
      before.fares.map((fare) =>
        fare.fare_id === "miway_apply" ? { ...fare, price: "3.50" } : fare,
      ),
    );
    assert.deepEqual(after.rules, before.rules);
    assert.deepEqual(await rows("SELECT * FROM pending_import"), []);
  },
);

test(
  "all-rejected publication clears the pending fare review and reports zero published fares",
  databaseTestOptions,
  async (t) => {
    const { rows, published } = await stageFareRejectionFixture(t);
    const before = await published();

    for (const fareId of [
      "miway_apply",
      "miway_price",
      "miway_remove",
      "miway_new",
    ]) {
      await saveTestFareStatus(fareId, {
        status: "rejected",
        reason: "No fare changes approved",
      }).expect(200);
    }

    const result = await request(app)
      .post(changesPath + "/publish")
      .expect(200);
    assert.equal(result.body.published_count, 0);
    assert.deepEqual(await published(), before);
    for (const table of [
      "pending_import",
      "stage_fares",
      "stage_fare_rules",
      "fare_change_statuses",
    ]) {
      assert.deepEqual(
        await rows("SELECT * FROM " + table),
        [],
        table + " should be empty",
      );
    }
    const repeat = await request(app)
      .post(changesPath + "/publish")
      .expect(404);
    assert.equal(repeat.body.code, "NO_PENDING_IMPORT");
  },
);

test(
  "a late publication failure rolls back fare and schedule changes, leaving the review retryable",
  databaseTestOptions,
  async (t) => {
    const { db, rows, published } = await stageFareRejectionFixture(t);
    for (const fareId of ["miway_apply", "miway_remove"]) {
      await saveTestFareStatus(fareId, { status: "approved" }).expect(200);
    }
    for (const fareId of ["miway_price", "miway_new"]) {
      await saveTestFareStatus(fareId, {
        status: "rejected",
        reason: "Keep the current fare",
      }).expect(200);
    }

    const before = await published();
    const snapshotQueries = [
      "SELECT * FROM pending_import",
      "SELECT * FROM stage_fares ORDER BY fare_id",
      "SELECT * FROM stage_fare_rules ORDER BY fare_id",
      "SELECT * FROM fare_change_statuses ORDER BY fare_id",
      "SELECT * FROM stage_routes ORDER BY route_id",
      "SELECT * FROM routes ORDER BY route_id",
    ];
    const pendingBefore = await Promise.all(snapshotQueries.map(rows));

    // Fail after the fare writes and stage cleanup to verify the whole publication is atomic.
    await db.query(`
    CREATE FUNCTION fail_fare_publication() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      RAISE EXCEPTION 'Fixture failure during pending import cleanup';
    END;
    $$;
    CREATE TRIGGER fail_fare_publication BEFORE DELETE ON pending_import
      FOR EACH ROW EXECUTE FUNCTION fail_fare_publication();
  `);
    const failure = await request(app)
      .post(changesPath + "/publish")
      .expect(500);
    assert.equal(failure.body.code, "FARE_PUBLISH_FAILED");
    assert.deepEqual(await published(), before);
    assert.deepEqual(
      await Promise.all(snapshotQueries.map(rows)),
      pendingBefore,
    );

    await db.query("DROP TRIGGER fail_fare_publication ON pending_import");
    const retry = await request(app)
      .post(changesPath + "/publish")
      .expect(200);
    assert.equal(retry.body.published_count, 2);
    const after = await published();
    assert.deepEqual(
      after.fares,
      before.fares.flatMap((fare) => {
        if (fare.fare_id === "miway_remove") return [];
        return fare.fare_id === "miway_apply"
          ? [{ ...fare, price: "3.50" }]
          : [fare];
      }),
    );
    assert.deepEqual(
      after.rules,
      before.rules.filter(({ fare_id }) => fare_id !== "miway_remove"),
    );
    assert.deepEqual(await rows("SELECT * FROM pending_import"), []);
  },
);
