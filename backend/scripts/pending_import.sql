-- Remembers which agency the upload waiting in the staging tables belongs to.
-- Only one row: a new upload replaces the previous pending one.
-- Used by GET /api/admin/fare-changes (#23) and Publish (#33).
-- Please run agencies.sql first.
-- Upgrade existing databases with uploads, reviews and publishes paused.
-- In one transaction run pending_import.sql, load_gtfs_records.sql,
-- compare_new_fares.sql, publish_fare_changes.sql and delete_staged_fare.sql.
-- Deploy the updated backend and frontend before resuming these operations.
CREATE TABLE IF NOT EXISTS pending_import (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    agency_id VARCHAR(100) NOT NULL REFERENCES agencies(agency_id),
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Existing pending uploads have no verified fare snapshot. A fare-aware importer
-- may set this flag only after validating and staging the entire agency snapshot.
ALTER TABLE pending_import
    ADD COLUMN IF NOT EXISTS fare_snapshot_complete BOOLEAN NOT NULL DEFAULT FALSE;

-- If the previous fare-safety migration is installed, this follow-up only needs
-- pending_import.sql followed by load_gtfs_records.sql in the same transaction.
-- A replacement upload receives a new ID even if it belongs to the same agency.
ALTER TABLE pending_import
    ADD COLUMN IF NOT EXISTS import_id UUID NOT NULL DEFAULT gen_random_uuid();
