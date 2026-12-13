"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../src/db");
const { listFareChanges, publishFareChanges } = require("../src/fareChanges");

function mockQueries(t, { pending, changes = [], failOn } = {}) {
  const calls = [];
  t.mock.method(pool, "query", async (sql, parameters = []) => {
    const normalized = sql.trim().replace(/\s+/g, " ");
    calls.push({ sql: normalized, parameters });
    if (failOn && normalized.includes(failOn))
      throw new Error("Fixture database unavailable");
    assert.match(normalized, /FROM pending_import/);
    assert.match(normalized, /compare_fares\(pi\.agency_id\)/);
    if (!pending) return { rows: [] };
    const fareRows = changes.length ? changes : [{ fare_id: null }];
    return { rows: fareRows.map((row) => ({ ...pending, ...row })) };
  });
  return calls;
}

test("no pending upload returns an empty list and null snapshot metadata", async (t) => {
  const calls = mockQueries(t);
  const result = await listFareChanges();
  assert.deepEqual(result, {
    agencyId: null,
    agencyName: null,
    uploadedAt: null,
    fareSnapshotComplete: null,
    scheduleImportId: null,
    count: 0,
    changes: [],
  });
  assert.equal(calls.length, 1);
});

test("fare changes for the pending agency are returned in the Review Updates format", async (t) => {
  const uploadedAt = "2026-11-20T18:00:00.000Z";
  const calls = mockQueries(t, {
    pending: {
      agency_id: "miway",
      agency_name: "MiWay",
      uploaded_at: uploadedAt,
      fare_snapshot_complete: true,
    },
    changes: [
      {
        fare_id: "miway_A",
        new_price: "3.50",
        old_price: "3.10",
        currency_type: "CAD",
        transfer_duration: "7200",
        changed_type: "Price changed",
      },
      {
        fare_id: "miway_B",
        new_price: null,
        old_price: "2.00",
        currency_type: null,
        transfer_duration: null,
        changed_type: "Fare removed",
      },
      {
        fare_id: "miway_senior",
        new_price: "4.00",
        old_price: null,
        currency_type: "CAD",
        transfer_duration: null,
        changed_type: "New fare",
      },
    ],
  });
  const result = await listFareChanges();
  assert.equal(calls.length, 1);
  assert.match(
    calls[0].sql,
    /LEFT JOIN agencies a ON a\.agency_id = pi\.agency_id/,
  );
  assert.equal(result.agencyId, "miway");
  assert.equal(result.agencyName, "MiWay");
  assert.equal(result.uploadedAt, uploadedAt);
  assert.equal(result.fareSnapshotComplete, true);
  assert.equal(result.changes.length, 3);
  assert.equal(result.count, 3);
  assert.deepEqual(result.changes[0], {
    fare_id: "miway_A",
    agency_id: "miway",
    old_price: "3.10",
    new_price: "3.50",
    currency_type: "CAD",
    transfer_duration: "7200",
    changed_type: "Price changed",
    status: "waiting",
  });
  assert.equal(result.changes[1].new_price, null);
  assert.equal(result.changes[1].changed_type, "Fare removed");
  assert.equal(result.changes[1].status, "waiting");
  assert.equal(result.changes[2].old_price, null);
  assert.equal(result.changes[2].changed_type, "New fare");
  assert.equal(result.changes[2].status, "waiting");
  // The API leaves the category absent. Review Updates owns the display fallback.
  assert.ok(
    result.changes.every(
      (change) => !Object.hasOwn(change, "rider_category_name"),
    ),
  );
});

test("an unverified pending upload retains its metadata and returns no fare changes", async (t) => {
  const uploadedAt = "2026-11-20T18:00:00.000Z";
  const scheduleImportId = "d50a9183-0580-43d5-8a8e-a5cc452da7f5";
  mockQueries(t, {
    pending: {
      agency_id: "ttc",
      agency_name: null,
      uploaded_at: uploadedAt,
      fare_snapshot_complete: false,
      schedule_import_id: scheduleImportId,
    },
  });
  const result = await listFareChanges();
  assert.equal(result.agencyId, "ttc");
  assert.equal(result.agencyName, null);
  assert.equal(result.uploadedAt, uploadedAt);
  assert.equal(result.fareSnapshotComplete, false);
  assert.equal(result.scheduleImportId, scheduleImportId);
  assert.deepEqual(result.changes, []);
  assert.equal(result.count, 0);
});

test("database errors are passed on to the caller", async (t) => {
  mockQueries(t, {
    pending: { agency_id: "miway", uploaded_at: null },
    failOn: "compare_fares",
  });
  await assert.rejects(listFareChanges(), /Fixture database unavailable/);
});

test("publishFareChanges tracks the exact number of changes being published", async (t) => {
  const agencyId = "ttc";
  const query = t.mock.method(pool, "query", async (sql) => {
    const normalized = sql.trim().replace(/\s+/g, " ");
    if (normalized.includes("FROM pending_import")) {
      return { rowCount: 1, rows: [{ agency_id: agencyId }] };
    }
    if (normalized === "SELECT publish_changes($1) AS published_count") {
      return { rowCount: 1, rows: [{ published_count: 5 }] };
    }
    assert.fail(`Unexpected SQL query: ${normalized}`);
  });
  const result = await publishFareChanges();

  assert.equal(result.published_count, 5);
  assert.equal(query.mock.callCount(), 2);
});
