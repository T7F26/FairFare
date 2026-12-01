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

function scheduleZip(label, fareFiles) {
  const files = {
    "agency.txt": "agency_id,agency_name,agency_url,agency_timezone\nmiway,MiWay,https://example.test,America/Toronto\n",
    "stops.txt": "stop_id,stop_name,stop_lat,stop_lon\nS1,Central,43.6,-79.6\nS2,Park,43.7,-79.7\n",
    "routes.txt": "route_id,agency_id,route_short_name,route_type\nR1,miway," + label + ",3\n",
    "trips.txt": "route_id,service_id,trip_id\nR1,WK,T1\n",
    "stop_times.txt": "trip_id,arrival_time,departure_time,stop_id,stop_sequence\nT1,08:00:00,08:00:00,S1,1\nT1,08:20:00,08:20:00,S2,2\n",
    "calendar_dates.txt": "service_id,date,exception_type\nWK,20261130,1\n",
    ...fareFiles,
  };
  const zip = new ZipFile();
  for (const [name, text] of Object.entries(files)) zip.addBuffer(Buffer.from(text), name);
  const contents = buffer(zip.outputStream);
  zip.end();
  return contents;
}

test("GTFS fare safety from uploaded ZIP through direct SQL publication", {
  skip: !databaseUrl && "Set FAIRFARE_FARES_TEST_DATABASE_URL to an isolated loopback test database.",
}, async (t) => {
  const url = new URL(databaseUrl);
  assert.ok(
    ["postgres:", "postgresql:"].includes(url.protocol) && url.hostname === "127.0.0.1" &&
    url.port && !url.search && !url.hash && /^\/fairfare_fares_test_[a-z0-9_]+$/.test(url.pathname),
    "Use a dedicated fairfare_fares_test_* database on a loopback PostgreSQL instance."
  );
  const schema = "fare_test_" + randomUUID().replaceAll("-", "");
  const connection = { connectionString: databaseUrl, connectionTimeoutMillis: 5000 };
  const control = new Pool(connection);
  const db = new Pool({ ...connection, options: "-c search_path=" + schema });
  let schemaCreated = false;
  t.after(async () => {
    try {
      await db.end();
      if (schemaCreated) await control.query("DROP SCHEMA " + schema + " CASCADE");
    } finally {
      await control.end();
    }
  });
  await control.query("CREATE SCHEMA " + schema);
  schemaCreated = true;
  t.mock.method(appPool, "connect", () => db.connect());
  t.mock.method(appPool, "query", (...args) => db.query(...args));

  async function applyScript(file) {
    await db.query(await readFile(path.join(__dirname, "..", "scripts", file), "utf8"));
  }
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
      code: "P0001", message: "No approved changes to publish",
    });
  }

  for (const file of ["agencies.sql", "initialsetup.sql", "load_gtfs_records.sql", "fare_change_statuses.sql"]) {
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
  const migration = await Promise.all([
    "pending_import.sql", "load_gtfs_records.sql", "compare_new_fares.sql",
    "publish_fare_changes.sql", "delete_staged_fare.sql",
  ].map((file) => readFile(path.join(__dirname, "..", "scripts", file), "utf8")));
  // Exercise the documented upgrade transaction and confirm it can be reapplied.
  await db.query(migration.join("\n"));
  await db.query(migration.join("\n"));
  const before = await published();
  assert.equal(before.fares.length, 4);
  assert.equal(before.rules.length, 4);
  assert.deepEqual(await rows("SELECT fare_snapshot_complete FROM pending_import"), [{ fare_snapshot_complete: false }]);
  await directPublishMustFail("miway");

  // Replace an older verified import. Neither its evidence nor its approvals can carry forward.
  await db.query(`
    UPDATE pending_import SET fare_snapshot_complete = true;
    INSERT INTO stage_fares (fare_id, price, currency_type, payment_method) VALUES ('keep', '3', 'CAD', '0')
  `);
  for (const [kind, fareFiles] of [
    ["missing", {}],
    ["empty", { "fare_attributes.txt": "", "fare_rules.txt": "fare_id,route_id\n" }],
    ["unparsed-v1", {
      "fare_attributes.txt": "fare_id,price,currency_type,payment_method,transfers\nkeep,1.50,CAD,0,0\n",
      "fare_rules.txt": "fare_id,route_id\nkeep,R1\n",
    }],
    ["unsupported-v2", { "fare_products.txt": "fare_product_id,amount,currency\nkeep,1.50,CAD\n" }],
  ]) {
    await t.test(kind + " fare data preserves the published rows and rules", async () => {
      const upload = await request(app).post("/api/admin/import").field("agency", "miway")
        .attach("file", await scheduleZip(kind, fareFiles), "schedule.zip").expect(200);
      assert.equal(upload.body.fareSnapshotComplete, false);
      assert.equal(upload.body.recordsImported, 7);
      assert.deepEqual(await rows("SELECT route_short_name FROM stage_routes"), [{ route_short_name: kind }]);
      assert.deepEqual(await rows("SELECT * FROM stage_fares"), []);
      assert.deepEqual(await rows("SELECT * FROM fare_change_statuses WHERE agency_id = 'miway'"), []);

      const review = await request(app).get(changesPath).expect(200);
      assert.equal(review.body.agencyId, "miway");
      assert.equal(review.body.fareSnapshotComplete, false);
      assert.deepEqual(review.body.changes, []);
      assert.deepEqual(await rows("SELECT * FROM compare_fares('miway')"), []);
      const approval = await request(app).patch(changesPath + "/miway_retire/status")
        .send({ status: "approved" }).expect(404);
      assert.equal(approval.body.code, "FARE_NOT_FOUND");

      // Even manually inserted approvals and nonempty staging cannot authorize a snapshot.
      await db.query(`
        INSERT INTO fare_change_statuses (agency_id, fare_id, status) VALUES ('miway', 'miway_retire', 'approved');
        INSERT INTO stage_fares (fare_id, price, currency_type, payment_method) VALUES ('keep', '9', 'CAD', '0')
      `);
      assert.deepEqual(await rows("SELECT * FROM compare_fares('miway')"), []);
      const failure = await request(app).post(changesPath + "/publish").expect(400);
      assert.equal(failure.body.code, "NO_APPROVED_CHANGES");
      await directPublishMustFail("miway");
      assert.deepEqual(await published(), before);
      assert.deepEqual(await rows("SELECT fare_snapshot_complete FROM pending_import"), [{ fare_snapshot_complete: false }]);
    });
  }

  await t.test("manually removing a staged fare invalidates its snapshot", async () => {
    await db.query(`
      TRUNCATE stage_fares;
      UPDATE pending_import SET fare_snapshot_complete = true;
      INSERT INTO stage_fares (fare_id, price) VALUES ('extra', '2'), ('keep', '3');
      SELECT delete_staged_fare('ttc', 'ttc_keep');
      SELECT delete_staged_fare('miway', 'miway_missing');
    `);
    assert.deepEqual(await rows("SELECT fare_snapshot_complete FROM pending_import"), [{ fare_snapshot_complete: true }]);
    await db.query("SELECT delete_staged_fare('miway', 'miway_keep')");
    assert.deepEqual(await rows("SELECT fare_id FROM stage_fares"), [{ fare_id: "extra" }]);
    assert.deepEqual(await rows("SELECT fare_snapshot_complete FROM pending_import"), [{ fare_snapshot_complete: false }]);
    assert.deepEqual(await rows("SELECT * FROM compare_fares('miway')"), []);
    await directPublishMustFail("miway");
    assert.deepEqual(await published(), before);
  });

  await t.test("direct schedule processing cannot publish residual fare rows or rules", async () => {
    await assert.rejects(db.query("SELECT process_gtfs_records('ttc')"), {
      code: "P0001", message: "Staged schedule belongs to another agency",
    });
    await db.query(`
      INSERT INTO stage_fares (fare_id, price) VALUES ('keep', 'invalid-price');
      INSERT INTO stage_fare_rules (fare_id, origin_id) VALUES ('keep', 'unverified-zone');
      SELECT process_gtfs_records('miway');
    `);
    assert.deepEqual(await rows("SELECT route_id FROM routes"), [{ route_id: "miway_R1" }]);
    assert.deepEqual(await published(), before);
    await directPublishMustFail("miway");
  });

  await t.test("a verified snapshot publishes only current approved differences for its agency", async () => {
    // Simulate a trusted fare-aware producer; the schedule-only HTTP importer cannot set this flag.
    await db.query(`
      TRUNCATE stage_fares, stage_fare_rules, fare_change_statuses;
      UPDATE pending_import SET fare_snapshot_complete = true, uploaded_at = NOW();
      INSERT INTO fare_change_statuses (agency_id, fare_id, status, updated_at)
        VALUES ('miway', 'miway_stale', 'approved', NOW() - INTERVAL '1 day');
    `);
    // Fail closed when the unlogged staging rows have been lost.
    assert.deepEqual(await rows("SELECT * FROM compare_fares('miway')"), []);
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
    assert.deepEqual(review.body.changes.map(({ fare_id, changed_type, status }) => [fare_id, changed_type, status]), [
      ["miway_keep", "Price changed", "waiting"], ["miway_new", "New fare", "waiting"],
      ["miway_retire", "Fare removed", "waiting"], ["miway_stale", "Fare removed", "waiting"],
    ]);
    for (const id of ["miway_keep", "miway_new", "miway_retire"]) {
      await request(app).patch(changesPath + "/" + id + "/status").send({ status: "approved" }).expect(200);
    }
    assert.deepEqual(await published(), before);
    const result = await request(app).post(changesPath + "/publish").expect(200);
    assert.equal(result.body.published_count, 3);
    const after = await published();
    assert.deepEqual(after.fares.map(({ fare_id, price }) => [fare_id, price]), [
      ["miway_keep", "3.50"], ["miway_new", "2.00"], ["miway_stale", "5.00"], ["ttc_other", "6.00"],
    ]);
    assert.deepEqual(after.rules.filter((rule) => rule.fare_id !== "miway_new"),
      before.rules.filter((rule) => rule.fare_id !== "miway_retire"));
    assert.deepEqual(after.rules.filter((rule) => rule.fare_id === "miway_new")
      .map(({ route_id, origin_id }) => [route_id, origin_id]), [["miway_R2", "new-zone"]]);
    assert.deepEqual(await rows("SELECT * FROM pending_import"), []);
    await directPublishMustFail("miway");
  });
});
