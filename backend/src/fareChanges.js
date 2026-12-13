"use strict";
const pool = require("./db");

const VALID_STATUSES = new Set(["approved", "rejected", "waiting"]);

// Returns the agency of the pending GTFS import, or throws a 404 error when there is none.
async function getPendingAgencyId(client) {
  const { rows } = await client.query(
    "SELECT agency_id FROM pending_import WHERE id = 1",
  );
  if (rows.length) return rows[0].agency_id;

  const err = new Error("No pending GTFS import found.");
  err.statusCode = 404;
  err.code = "NO_PENDING_IMPORT";
  throw err;
}

// Lists the fare changes for the agency whose upload is waiting in staging.
// Uses compare_fares (backend/scripts/compare_new_fares.sql), the
// pending_import table (backend/scripts/pending_import.sql), and
// fare_change_statuses (backend/scripts/fare_change_statuses.sql).
async function listFareChanges() {
  // Read metadata, comparisons and their approvals from the same database snapshot.
  const { rows } = await pool.query(
    `SELECT pi.agency_id, a.agency_name, pi.uploaded_at,
       pi.fare_snapshot_complete AND EXISTS (SELECT 1 FROM stage_fares) AS fare_snapshot_complete,
       CASE WHEN NOT pi.fare_snapshot_complete AND has_staged_schedule()
            THEN pi.import_id END AS schedule_import_id,
       cf.fare_id, cf.new_price, cf.old_price, cf.currency_type, cf.transfer_duration, cf.changed_type,
       COALESCE(fcs.status, 'waiting') AS status,
       fcs.reason
     FROM pending_import pi
     LEFT JOIN agencies a ON a.agency_id = pi.agency_id
     LEFT JOIN LATERAL compare_fares(pi.agency_id) cf ON TRUE
     LEFT JOIN fare_change_statuses fcs
       ON fcs.agency_id = pi.agency_id AND fcs.fare_id = cf.fare_id AND fcs.updated_at >= pi.uploaded_at
     WHERE pi.id = 1
     ORDER BY cf.fare_id`,
  );

  if (!rows.length) {
    return {
      agencyId: null,
      agencyName: null,
      uploadedAt: null,
      fareSnapshotComplete: null,
      scheduleImportId: null,
      count: 0,
      changes: [],
    };
  }
  const {
    agency_id: agencyId,
    agency_name: agencyName,
    uploaded_at: uploadedAt,
    fare_snapshot_complete: fareSnapshotComplete,
    schedule_import_id: scheduleImportId,
  } = rows[0];
  // A pending import with no changes still supplies a metadata row via LEFT JOIN.
  const changes = rows
    .filter((row) => row.fare_id != null)
    .map((row) => {
      const status = row.status || "waiting";
      const item = {
        fare_id: row.fare_id,
        agency_id: agencyId,
        old_price: row.old_price,
        new_price: row.new_price,
        currency_type: row.currency_type,
        transfer_duration: row.transfer_duration,
        changed_type: row.changed_type,
        status,
      };
      if (status === "rejected" && row.reason) {
        item.reason = row.reason;
      }
      return item;
    });

  return {
    agencyId,
    agencyName,
    uploadedAt,
    fareSnapshotComplete,
    scheduleImportId,
    count: changes.length,
    changes,
  };
}

// True when every changed fare in the pending import is approved or rejected.
async function areAllFareChangesResolved(client, agencyId) {
  const result = await client.query(
    `SELECT
       COUNT(*)::int AS total_count,
       COUNT(*) FILTER (WHERE COALESCE(fcs.status, 'waiting') IN ('approved', 'rejected'))::int AS resolved_count
     FROM compare_fares($1) cf
     JOIN pending_import pi ON pi.id = 1 AND pi.agency_id = $1
     LEFT JOIN fare_change_statuses fcs
       ON fcs.agency_id = $1 AND fcs.fare_id = cf.fare_id AND fcs.updated_at >= pi.uploaded_at`,
    [agencyId],
  );

  const { total_count: totalCount, resolved_count: resolvedCount } =
    result.rows[0];
  return totalCount > 0 && totalCount === resolvedCount;
}

// Sets one changed fare to waiting, approved or rejected (a reject needs a reason).
async function setFareChangeStatus(fareId, status, reason = null) {
  const normalizedFareId = String(fareId || "").trim();
  const normalizedStatus = String(status || "")
    .trim()
    .toLowerCase();

  if (!normalizedFareId) {
    const err = new Error("Fare ID is required.");
    err.statusCode = 400;
    err.code = "INVALID_FARE_ID";
    throw err;
  }

  if (!VALID_STATUSES.has(normalizedStatus)) {
    const err = new Error(
      "Status must be 'approved', 'rejected', or 'waiting'.",
    );
    err.statusCode = 400;
    err.code = "INVALID_STATUS";
    throw err;
  }

  const trimmedReason = typeof reason === "string" ? reason.trim() : "";
  if (normalizedStatus === "rejected" && !trimmedReason) {
    const err = new Error(
      "Rejection reason is required when rejecting a fare change.",
    );
    err.statusCode = 400;
    err.code = "REJECTION_REASON_REQUIRED";
    throw err;
  }
  const storedReason = normalizedStatus === "rejected" ? trimmedReason : null;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Keep a replacement upload or publication from interleaving with approval.
    await client.query("SELECT pg_advisory_xact_lock($1, $2)", [16421, 16]);
    const agencyId = await getPendingAgencyId(client);
    const result = await client.query(
      `INSERT INTO fare_change_statuses (agency_id, fare_id, status, reason, updated_at)
       SELECT $1, cf.fare_id, $3, $4, clock_timestamp() FROM compare_fares($1) cf WHERE cf.fare_id = $2
       ON CONFLICT (agency_id, fare_id)
       DO UPDATE SET status = EXCLUDED.status, reason = EXCLUDED.reason, updated_at = EXCLUDED.updated_at`,
      [agencyId, normalizedFareId, normalizedStatus, storedReason],
    );
    if (!result.rowCount) {
      const err = new Error("Fare change not found in current pending import.");
      err.statusCode = 404;
      err.code = "FARE_NOT_FOUND";
      throw err;
    }

    const allApproved = await areAllFareChangesResolved(client, agencyId);
    await client.query("COMMIT");
    const response = {
      fare_id: normalizedFareId,
      agency_id: agencyId,
      status: normalizedStatus,
      allApproved,
    };
    if (storedReason) {
      response.reason = storedReason;
    }
    return response;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// Publishes the approved fare changes of the pending import and returns how many were published.
async function publishFareChanges() {
  const agencyId = await getPendingAgencyId(pool);
  const result = await pool.query(
    "SELECT publish_changes($1) AS published_count",
    [agencyId],
  );
  const published_count = result.rows[0].published_count;
  return { agencyId, published_count };
}

module.exports = { listFareChanges, setFareChangeStatus, publishFareChanges };
