// Review Updates screen
// Story A5 - See Changed Fares, task #22: table of changed fares for admins
// Story A6 - Approve Fare Change, task #27: Approve and Undo buttons
// Task #29: Confirmation message when a fare is approved
// Story A8 - Publish Approved Changes, task #32: Publish button
// Issue #250 - Reject fare change with reason & publish when resolved

import { useCallback, useEffect, useRef, useState } from 'react';
import NoFareDataNotice from './NoFareDataNotice.jsx';
import PublishFeedback from './PublishFeedback.jsx';
import {
  MISSING_REJECT_REASON_MESSAGE,
  formatRejectResultMessage,
  validateRejectReason,
} from './reviewUpdatesHelpers.js';
import './ReviewUpdates.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
const CHANGES_URL = `${API_URL}/api/admin/fare-changes`;
const SCHEDULE_PUBLISH_URL = `${API_URL}/api/admin/schedules/publish`;
const importDateFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Toronto',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

// A trimmed name, or an empty string when there is none.
function displayName(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// The Review Updates heading with the agency and the import date.
function reviewTitle(agencyName, uploadedAt) {
  if (!agencyName) return 'Review updates';

  const date = typeof uploadedAt === 'string' ? new Date(uploadedAt) : null;
  const agencyTitle = `Review updates – ${agencyName}`;
  return date && Number.isFinite(date.getTime())
    ? `${agencyTitle} (imported ${importDateFormat.format(date)})`
    : agencyTitle;
}

// Shows a price like $3.50, or a dash when there is no old price.
function formatPrice(price) {
  if (price === null || price === undefined || price === '') return '—';
  return `$${Number(price).toFixed(2)}`;
}

// Saves the fare status (and optional rejection reason) using the backend.
async function saveStatus(fareId, status, reason = null) {
  const payload = status === 'rejected' ? { status, reason } : { status };
  const response = await fetch(
    `${CHANGES_URL}/${encodeURIComponent(fareId)}/status`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const err = new Error(body?.message || 'Saving the status failed');
    err.code = body?.code;
    throw err;
  }

  return response.json().catch(() => ({}));
}

// Review Updates screen: the changed fares with Approve, Reject and Publish.
export default function ReviewUpdates({ onBackToImport }) {
  const [changes, setChanges] = useState([]);
  const [pendingImport, setPendingImport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statuses, setStatuses] = useState({});
  const [reasons, setReasons] = useState({});
  const [rejectingId, setRejectingId] = useState(null);
  const [rejectDrafts, setRejectDrafts] = useState({});
  const [rejectErrors, setRejectErrors] = useState({});
  const [saveError, setSaveError] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [savingIds, setSavingIds] = useState({});
  const [publishing, setPublishing] = useState(false);
  const [publishFeedback, setPublishFeedback] = useState(null);
  const publishInFlight = useRef(false);
  const latestLoad = useRef(0);

  const loadChanges = useCallback(() => {
    const loadVersion = ++latestLoad.current;

    return fetch(CHANGES_URL)
      .then((response) => {
        if (!response.ok) throw new Error('Request failed');
        return response.json();
      })
      .then((data) => {
        if (loadVersion !== latestLoad.current) return;

        const list = Array.isArray(data) ? data : data?.changes || [];
        const {
          agencyId,
          agencyName,
          uploadedAt,
          fareSnapshotComplete,
          scheduleImportId,
        } = data || {};
        const nextStatuses = Object.fromEntries(
          list.map((change) => [change.fare_id, change.status || 'waiting']),
        );
        const nextReasons = Object.fromEntries(
          list
            .filter((change) => change.status === 'rejected' && change.reason)
            .map((change) => [change.fare_id, change.reason]),
        );

        setChanges(list);
        setPendingImport({
          agencyId,
          agencyName,
          uploadedAt,
          fareSnapshotComplete,
          scheduleImportId,
        });
        setStatuses(nextStatuses);
        setReasons(nextReasons);
        setRejectingId(null);
        setRejectErrors({});
        setError('');
      })
      .catch(() => {
        if (loadVersion === latestLoad.current) {
          setError('Could not load fare changes. Try again.');
        }
      })
      .finally(() => {
        if (loadVersion === latestLoad.current) setLoading(false);
      });
  }, []);

  useEffect(() => {
    loadChanges();
  }, [loadChanges]);

  function openRejectForm(fareId) {
    if (savingIds[fareId] || publishInFlight.current) return;
    setSaveError('');
    setConfirmation('');
    setRejectErrors((current) => ({ ...current, [fareId]: '' }));
    setRejectDrafts((current) => ({
      ...current,
      [fareId]: current[fareId] ?? reasons[fareId] ?? '',
    }));
    setRejectingId(fareId);
  }

  function cancelRejectForm(fareId) {
    setRejectErrors((current) => ({ ...current, [fareId]: '' }));
    setRejectingId((current) => (current === fareId ? null : current));
  }

  async function submitRejection(fareId) {
    if (savingIds[fareId] || publishInFlight.current) return;

    const draft = rejectDrafts[fareId] ?? '';
    const check = validateRejectReason(draft);
    if (!check.valid) {
      setRejectErrors((current) => ({ ...current, [fareId]: check.message }));
      return;
    }

    const trimmedReason = draft.trim();
    const oldStatus = statuses[fareId];
    const oldReason = reasons[fareId];

    setSaveError('');
    setConfirmation('');
    setRejectErrors((current) => ({ ...current, [fareId]: '' }));
    setSavingIds((current) => ({ ...current, [fareId]: true }));
    setStatuses((current) => ({ ...current, [fareId]: 'rejected' }));
    setReasons((current) => ({ ...current, [fareId]: trimmedReason }));

    try {
      const saved = await saveStatus(fareId, 'rejected', trimmedReason);
      setReasons((current) => ({
        ...current,
        [fareId]: saved?.reason ?? trimmedReason,
      }));
      setRejectingId((current) => (current === fareId ? null : current));
      const msg = formatRejectResultMessage(true);
      setConfirmation(msg.text);
    } catch (err) {
      setStatuses((current) => ({ ...current, [fareId]: oldStatus }));
      setReasons((current) => {
        const next = { ...current };
        if (oldReason) next[fareId] = oldReason;
        else delete next[fareId];
        return next;
      });
      if (err?.code === 'REJECTION_REASON_REQUIRED') {
        setRejectErrors((current) => ({
          ...current,
          [fareId]: err.message || MISSING_REJECT_REASON_MESSAGE,
        }));
      } else {
        const msg = formatRejectResultMessage(false);
        setSaveError(msg.text);
      }
    } finally {
      setSavingIds((current) => ({ ...current, [fareId]: false }));
    }
  }

  // Approve or undo a fare.
  async function changeStatus(fareId, newStatus) {
    if (savingIds[fareId] || publishInFlight.current) return;

    const oldStatus = statuses[fareId];
    const oldReason = reasons[fareId];

    setSaveError('');
    setConfirmation('');
    setRejectErrors((current) => ({ ...current, [fareId]: '' }));
    setSavingIds((current) => ({
      ...current,
      [fareId]: true,
    }));
    setStatuses((current) => ({ ...current, [fareId]: newStatus }));
    if (newStatus === 'waiting') {
      setReasons((current) => {
        const next = { ...current };
        delete next[fareId];
        return next;
      });
    }

    try {
      await saveStatus(fareId, newStatus);

      if (newStatus === 'approved') {
        setConfirmation('Fare approved');
      } else {
        setConfirmation('Approval undone');
      }
    } catch {
      setStatuses((current) => ({ ...current, [fareId]: oldStatus }));
      if (oldReason) {
        setReasons((current) => ({ ...current, [fareId]: oldReason }));
      }
      setSaveError('Could not save the change. Try again.');
    } finally {
      setSavingIds((current) => ({
        ...current,
        [fareId]: false,
      }));
    }
  }

  const approvedCount = changes.filter(
    (change) => statuses[change.fare_id] === 'approved',
  ).length;
  const rejectedCount = changes.filter(
    (change) => statuses[change.fare_id] === 'rejected',
  ).length;
  const resolvedCount = approvedCount + rejectedCount;
  const allResolved = changes.length > 0 && resolvedCount === changes.length;
  const savingStatus = Object.values(savingIds).some(Boolean);
  const agencyName = displayName(pendingImport?.agencyName);
  const noFareData =
    pendingImport?.agencyId != null &&
    pendingImport.fareSnapshotComplete === false;
  const hasChanges = !loading && !error && !noFareData && changes.length > 0;
  const scheduleImportId = pendingImport?.scheduleImportId;
  const canPublishSchedule =
    !loading &&
    !error &&
    noFareData &&
    typeof scheduleImportId === 'string' &&
    scheduleImportId.length > 0;

  async function handlePublish() {
    if (
      publishInFlight.current ||
      savingStatus ||
      (!hasChanges && !canPublishSchedule)
    )
      return;

    setConfirmation('');
    if (!canPublishSchedule && !allResolved) {
      setPublishFeedback({ outcome: 'no-approved' });
      return;
    }

    publishInFlight.current = true;
    setPublishing(true);
    setPublishFeedback(null);

    try {
      const response = canPublishSchedule
        ? await fetch(SCHEDULE_PUBLISH_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ importId: scheduleImportId }),
          })
        : await fetch(`${CHANGES_URL}/publish`, { method: 'POST' });
      const data = await response.json().catch(() => null);

      if (canPublishSchedule) {
        if (response.status === 404 || response.status === 409) {
          setPublishFeedback({ outcome: 'schedule-unavailable' });
          await loadChanges();
        } else if (response.ok && data?.status === 'published') {
          setPublishFeedback({ outcome: 'schedule-published' });
          // Tell Import Data to reload its last-updated dates (#258).
          window.dispatchEvent(new Event('fairfare:fares-published'));
          await loadChanges();
        } else {
          setPublishFeedback({ outcome: 'schedule-failed' });
        }
        return;
      }

      if (!response.ok) {
        setPublishFeedback({
          outcome:
            data?.code === 'NO_APPROVED_CHANGES' ? 'no-approved' : 'failed',
        });
        return;
      }

      setPublishFeedback({
        outcome: 'published',
        count: data?.published_count ?? 0,
        rejectedCount,
      });
      // Tell Import Data to reload its last-updated dates (#258).
      window.dispatchEvent(new Event('fairfare:fares-published'));
      await loadChanges();
    } catch {
      setPublishFeedback({
        outcome: canPublishSchedule ? 'schedule-failed' : 'failed',
      });
    } finally {
      publishInFlight.current = false;
      setPublishing(false);
    }
  }

  return (
    <div className="review-updates">
      <h2>{reviewTitle(error ? '' : agencyName, pendingImport?.uploadedAt)}</h2>

      {/* Task #29: Confirmation message */}
      {confirmation && (
        <p role="status" aria-live="polite" className="message success">
          {confirmation}
        </p>
      )}

      {loading && <p>Loading fare changes…</p>}

      {error && <p className="message error">✖ {error}</p>}

      {!loading && !error && noFareData && <NoFareDataNotice />}

      {!loading && !error && !noFareData && changes.length === 0 && (
        <p className="message">
          {pendingImport?.agencyId === null
            ? 'No pending import to review.'
            : 'No fare changes in this import.'}
        </p>
      )}

      {hasChanges && (
        <>
          <p className="summary">
            {approvedCount} approved, {rejectedCount} rejected of{' '}
            {changes.length} changes
          </p>

          <div className="fare-table">
            <table>
              <thead>
                <tr>
                  <th scope="col">Fare</th>
                  <th scope="col">Rider category</th>
                  <th scope="col">Agency</th>
                  <th scope="col">Old price</th>
                  <th scope="col">New price</th>
                  <th scope="col">Status</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>

              <tbody>
                {changes.map((change) => {
                  const currentStatus = statuses[change.fare_id] || 'waiting';
                  const approved = currentStatus === 'approved';
                  const rejected = currentStatus === 'rejected';
                  const reasonText = reasons[change.fare_id] || '';
                  const isRejecting = rejectingId === change.fare_id;
                  const saving = !!savingIds[change.fare_id];

                  return (
                    <tr key={`${change.agency_id}-${change.fare_id}`}>
                      <td className="fare-id">{change.fare_id}</td>
                      <td>
                        {displayName(change.rider_category_name) || 'Adult'}
                      </td>
                      <td>{agencyName || '—'}</td>

                      <td>{formatPrice(change.old_price)}</td>

                      <td className="new-price">
                        {formatPrice(change.new_price)}
                      </td>

                      <td
                        className={
                          approved
                            ? 'status approved'
                            : rejected
                              ? 'status rejected'
                              : 'status'
                        }
                      >
                        <div>
                          {approved
                            ? 'Approved'
                            : rejected
                              ? 'Rejected'
                              : 'Waiting for review'}
                        </div>
                        {rejected && reasonText && (
                          <div className="reject-reason">
                            Reason: {reasonText}
                          </div>
                        )}
                      </td>

                      <td>
                        {approved || rejected ? (
                          <button
                            type="button"
                            disabled={saving || publishing}
                            onClick={() =>
                              changeStatus(change.fare_id, 'waiting')
                            }
                          >
                            {saving ? 'Saving...' : 'Undo'}
                          </button>
                        ) : (
                          <div className="row-actions">
                            <button
                              type="button"
                              disabled={saving || publishing}
                              onClick={() =>
                                changeStatus(change.fare_id, 'approved')
                              }
                            >
                              {saving ? 'Saving...' : 'Approve'}
                            </button>
                            <button
                              type="button"
                              disabled={saving || publishing}
                              onClick={() => openRejectForm(change.fare_id)}
                            >
                              Reject
                            </button>
                          </div>
                        )}

                        {isRejecting && (
                          <div className="reject-form">
                            <label htmlFor={`reject-reason-${change.fare_id}`}>
                              Rejection reason
                            </label>
                            <input
                              id={`reject-reason-${change.fare_id}`}
                              type="text"
                              value={rejectDrafts[change.fare_id] ?? ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setRejectDrafts((current) => ({
                                  ...current,
                                  [change.fare_id]: val,
                                }));
                                if (rejectErrors[change.fare_id]) {
                                  setRejectErrors((current) => ({
                                    ...current,
                                    [change.fare_id]: '',
                                  }));
                                }
                              }}
                              disabled={saving || publishing}
                            />
                            {rejectErrors[change.fare_id] && (
                              <p role="alert" className="field-error">
                                {rejectErrors[change.fare_id]}
                              </p>
                            )}
                            <div className="reject-form-actions">
                              <button
                                type="button"
                                disabled={saving || publishing}
                                onClick={() => submitRejection(change.fare_id)}
                              >
                                {saving ? 'Saving...' : 'Confirm reject'}
                              </button>
                              <button
                                type="button"
                                disabled={saving || publishing}
                                onClick={() => cancelRejectForm(change.fare_id)}
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {saveError && (
            <p role="alert" className="message error">
              ✖ {saveError}
            </p>
          )}

          <p className="note">
            Riders keep seeing the old fares until the changes are published.
            Rejected fares keep their existing prices.
          </p>
        </>
      )}

      {(onBackToImport || hasChanges || canPublishSchedule) && (
        <div className="review-actions">
          {onBackToImport && (
            <button type="button" onClick={onBackToImport}>
              ← Back to Import Data
            </button>
          )}
          {(hasChanges || canPublishSchedule) && (
            <button
              type="button"
              className="publish-button"
              disabled={publishing || savingStatus}
              onClick={handlePublish}
            >
              {publishing
                ? 'Publishing…'
                : canPublishSchedule
                  ? 'Publish schedule data'
                  : 'Publish approved changes'}
            </button>
          )}
        </div>
      )}
      {publishFeedback && <PublishFeedback {...publishFeedback} />}
    </div>
  );
}
