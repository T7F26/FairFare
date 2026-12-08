// Review Updates screen
// Story A5 - See Changed Fares, task #22: table of changed fares for admins
// Story A6 - Approve Fare Change, task #27: Approve and Undo buttons
// Task #29: Confirmation message when a fare is approved
// Story Reject Fare Change: Reject button with a reason box
// Story A8 - Publish Approved Changes, task #32: Publish button

import { useCallback, useEffect, useRef, useState } from 'react'
import NoFareDataNotice from './NoFareDataNotice.jsx'
import PublishFeedback from './PublishFeedback.jsx'
import './ReviewUpdates.css'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000'
const CHANGES_URL = `${API_URL}/api/admin/fare-changes`
const SCHEDULE_PUBLISH_URL = `${API_URL}/api/admin/schedules/publish`
const importDateFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Toronto',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

function displayName(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function reviewTitle(agencyName, uploadedAt) {
  if (!agencyName) return 'Review updates'

  const date = typeof uploadedAt === 'string' ? new Date(uploadedAt) : null
  const agencyTitle = `Review updates – ${agencyName}`
  return date && Number.isFinite(date.getTime())
    ? `${agencyTitle} (imported ${importDateFormat.format(date)})`
    : agencyTitle
}

// Shows a price like $3.50, or a dash when there is no old price.
function formatPrice(price) {
  if (price === null || price === undefined || price === '') return '—'
  return `$${Number(price).toFixed(2)}`
}

// Saves the fare status using the backend from task #28.
// A rejected fare also sends the admin's reason (Reject Fare Change story).
async function saveStatus(fareId, status, reason) {
  const body = status === 'rejected' ? { status, reason } : { status }
  const response = await fetch(
    `${CHANGES_URL}/${encodeURIComponent(fareId)}/status`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }
  )

  if (!response.ok) {
    throw new Error('Saving the status failed')
  }
}

export default function ReviewUpdates({ onBackToImport }) {
  const [changes, setChanges] = useState([])
  const [pendingImport, setPendingImport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [statuses, setStatuses] = useState({})
  // Reasons for rejected fares, by fare id.
  const [reasons, setReasons] = useState({})
  // The fare whose reason box is open, and what the admin has typed.
  const [rejectingId, setRejectingId] = useState(null)
  const [reasonText, setReasonText] = useState('')
  const [saveError, setSaveError] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [savingIds, setSavingIds] = useState({})
  const [publishing, setPublishing] = useState(false)
  const [publishFeedback, setPublishFeedback] = useState(null)
  const publishInFlight = useRef(false)
  const latestLoad = useRef(0)

  const loadChanges = useCallback(() => {
    const loadVersion = ++latestLoad.current

    return fetch(CHANGES_URL)
      .then((response) => {
        if (!response.ok) throw new Error('Request failed')
        return response.json()
      })
      .then((data) => {
        // An older load must not restore fares after the publish refresh.
        if (loadVersion !== latestLoad.current) return

        const list = Array.isArray(data) ? data : data?.changes || []
        const { agencyId, agencyName, uploadedAt, fareSnapshotComplete, scheduleImportId } = data || {}
        const nextStatuses = Object.fromEntries(
          list.map((change) => [change.fare_id, change.status || 'waiting'])
        )
        const nextReasons = Object.fromEntries(
          list
            .filter((change) => change.reason)
            .map((change) => [change.fare_id, change.reason])
        )

        setChanges(list)
        setPendingImport({ agencyId, agencyName, uploadedAt, fareSnapshotComplete, scheduleImportId })
        setStatuses(nextStatuses)
        setReasons(nextReasons)
        setError('')
      })
      .catch(() => {
        if (loadVersion === latestLoad.current) {
          setError('Could not load fare changes. Try again.')
        }
      })
      .finally(() => {
        if (loadVersion === latestLoad.current) setLoading(false)
      })
  }, [])

  useEffect(() => {
    loadChanges()
  }, [loadChanges])

  // Approve, reject or undo a fare.
  // Display confirmation only when the backend saves successfully.
  async function changeStatus(fareId, newStatus, reason = '') {
    if (savingIds[fareId] || publishInFlight.current) return

    const oldStatus = statuses[fareId]
    const oldReason = reasons[fareId]

    setSaveError('')
    setConfirmation('')
    setSavingIds((current) => ({
      ...current,
      [fareId]: true,
    }))

    // Update the status label immediately.
    setStatuses((current) => ({
      ...current,
      [fareId]: newStatus,
    }))
    setReasons((current) => ({
      ...current,
      [fareId]: newStatus === 'rejected' ? reason : undefined,
    }))

    try {
      await saveStatus(fareId, newStatus, reason)

      if (newStatus === 'approved') {
        setConfirmation('Fare approved')
      } else if (newStatus === 'rejected') {
        setConfirmation('Fare rejected')
      } else if (oldStatus === 'rejected') {
        setConfirmation('Rejection undone')
      } else {
        setConfirmation('Approval undone')
      }
    } catch {
      // Restore the old status if saving fails.
      setStatuses((current) => ({
        ...current,
        [fareId]: oldStatus,
      }))
      setReasons((current) => ({
        ...current,
        [fareId]: oldReason,
      }))

      setSaveError('Could not save the change. Try again.')
    } finally {
      setSavingIds((current) => ({
        ...current,
        [fareId]: false,
      }))
    }
  }

  // Reject button: open the reason box for one fare.
  function openRejectBox(fareId) {
    setRejectingId(fareId)
    setReasonText('')
    setSaveError('')
    setConfirmation('')
  }

  function closeRejectBox() {
    setRejectingId(null)
    setReasonText('')
  }

  // Save the rejection with the typed reason.
  async function confirmReject(fareId) {
    const reason = reasonText.trim()
    // An empty reason is not saved. (The "Enter a reason for rejecting" message is a separate task.)
    if (!reason) return

    closeRejectBox()
    await changeStatus(fareId, 'rejected', reason)
  }

  const approvedCount = changes.filter(
    (change) => statuses[change.fare_id] === 'approved'
  ).length
  const savingStatus = Object.values(savingIds).some(Boolean)
  const agencyName = displayName(pendingImport?.agencyName)
  const noFareData = pendingImport?.agencyId != null && pendingImport.fareSnapshotComplete === false
  const hasChanges = !loading && !error && !noFareData && changes.length > 0
  const scheduleImportId = pendingImport?.scheduleImportId
  const canPublishSchedule = !loading && !error && noFareData && typeof scheduleImportId === 'string' && scheduleImportId.length > 0

  async function handlePublish() {
    if (publishInFlight.current || savingStatus || (!hasChanges && !canPublishSchedule)) return

    setConfirmation('')
    if (!canPublishSchedule && approvedCount === 0) {
      setPublishFeedback({ outcome: 'no-approved' })
      return
    }

    publishInFlight.current = true
    setPublishing(true)
    setPublishFeedback(null)

    try {
      const response = canPublishSchedule
        ? await fetch(SCHEDULE_PUBLISH_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ importId: scheduleImportId }),
          })
        : await fetch(`${CHANGES_URL}/publish`, { method: 'POST' })
      const data = await response.json().catch(() => null)

      if (canPublishSchedule) {
        if (response.status === 404 || response.status === 409) {
          setPublishFeedback({ outcome: 'schedule-unavailable' })
          // Refresh a stale screen before another submission is possible.
          await loadChanges()
        } else if (response.ok && data?.status === 'published') {
          setPublishFeedback({ outcome: 'schedule-published' })
          await loadChanges()
        } else {
          setPublishFeedback({ outcome: 'schedule-failed' })
        }
        return
      }

      if (!response.ok) {
        setPublishFeedback({
          outcome: data?.code === 'NO_APPROVED_CHANGES' ? 'no-approved' : 'failed',
        })
        return
      }

      setPublishFeedback({ outcome: 'published', count: data?.published_count })
      // The list may have changed even if the response lacks a valid count.
      await loadChanges()
    } catch {
      setPublishFeedback({ outcome: canPublishSchedule ? 'schedule-failed' : 'failed' })
    } finally {
      publishInFlight.current = false
      setPublishing(false)
    }
  }

  return (
    <div className="review-updates">
      <h2>{reviewTitle(error ? '' : agencyName, pendingImport?.uploadedAt)}</h2>

      {/* Task #29: Confirmation message */}
      {confirmation && (
        <p
          role="status"
          aria-live="polite"
          className="message success"
        >
          {confirmation}
        </p>
      )}

      {loading && <p>Loading fare changes…</p>}

      {error && (
        <p className="message error">✖ {error}</p>
      )}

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
            {approvedCount} of {changes.length} changes approved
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
                  const approved =
                    statuses[change.fare_id] === 'approved'
                  const rejected =
                    statuses[change.fare_id] === 'rejected'
                  const reasonOpen = rejectingId === change.fare_id
                  const reasonInputId = `reject-reason-${change.fare_id}`

                  const saving = !!savingIds[change.fare_id]

                  return (
                    <tr
                      key={`${change.agency_id}-${change.fare_id}`}
                    >
                      <td className="fare-id">{change.fare_id}</td>
                      <td>{displayName(change.rider_category_name) || 'Adult'}</td>
                      <td>{agencyName || '—'}</td>

                      <td>
                        {formatPrice(change.old_price)}
                      </td>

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
                        {approved && 'Approved'}
                        {rejected &&
                          (reasons[change.fare_id]
                            ? `Rejected - reason: ${reasons[change.fare_id]}`
                            : 'Rejected')}
                        {!approved && !rejected && 'Waiting for review'}
                      </td>

                      <td>
                        {approved || rejected ? (
                          <button
                            type="button"
                            disabled={saving || publishing}
                            onClick={() =>
                              changeStatus(
                                change.fare_id,
                                'waiting'
                              )
                            }
                          >
                            {saving ? 'Saving...' : 'Undo'}
                          </button>
                        ) : reasonOpen ? (
                          <div className="reject-box">
                            <label htmlFor={reasonInputId}>
                              Reason for rejecting
                            </label>
                            <input
                              id={reasonInputId}
                              type="text"
                              value={reasonText}
                              placeholder="e.g. typo in file"
                              onChange={(event) =>
                                setReasonText(event.target.value)
                              }
                            />
                            <div className="reject-box-buttons">
                              <button
                                type="button"
                                disabled={saving || publishing}
                                onClick={() => confirmReject(change.fare_id)}
                              >
                                Confirm reject
                              </button>
                              <button
                                type="button"
                                onClick={closeRejectBox}
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="action-buttons">
                            <button
                              type="button"
                              disabled={saving || publishing}
                              onClick={() =>
                                changeStatus(
                                  change.fare_id,
                                  'approved'
                                )
                              }
                            >
                              {saving ? 'Saving...' : 'Approve'}
                            </button>
                            <button
                              type="button"
                              disabled={saving || publishing}
                              onClick={() => openRejectBox(change.fare_id)}
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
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
            Riders keep seeing the old fares until the changes
            are published.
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
              {publishing ? 'Publishing…' : canPublishSchedule ? 'Publish schedule data' : 'Publish approved changes'}
            </button>
          )}
        </div>
      )}
      {publishFeedback && <PublishFeedback {...publishFeedback} />}
    </div>
  )
}
