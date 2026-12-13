// Import Data screen (story A3 - Upload GTFS File)
// Task #12: agency dropdown, file picker and Upload button
// Task #11: upload error messages
// Task #258: last-updated date table under the upload form (See Last-Updated Date story)

import { useState } from 'react';
import NoFareDataNotice from './NoFareDataNotice.jsx';
import AgencyLastUpdated from './AgencyLastUpdated.jsx';
import './ImportData.css';

const AGENCIES = [
  'TTC',
  'GO Transit',
  'MiWay',
  'York Region Transit',
  'Brampton Transit',
  'Durham Region Transit',
];

// The backend address comes from the VITE_API_URL environment variable,
// so it also works on the test environment. On your own computer it uses localhost.
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
const UPLOAD_URL = `${API_URL}/api/admin/import`;

// Error codes the backend sends back, and the message we show for each.
// These match Reinaldo's GTFS validation (backend/src/validation/gtfs.js).
const ERROR_MESSAGES = {
  FILE_UNREADABLE: 'File could not be read. The old data was kept.',
  INVALID_GTFS: 'File could not be read. The old data was kept.',
  AGENCY_MISMATCH: 'This file does not match the chosen agency.',
  UNSUPPORTED_GTFS: 'This GTFS service type is not supported yet.',
};

// The backend sends a count for each GTFS file (stops, routes, trips...). Add them up.
function totalRecords(data) {
  if (typeof data.recordsImported === 'number') return data.recordsImported;
  return Object.values(data.recordCounts || {}).reduce(
    (sum, count) => sum + count,
    0,
  );
}

// Checks we can do before sending anything to the backend.
function checkBeforeUpload(agency, file) {
  if (!agency) return 'Choose an agency.';
  if (!file) return 'Choose a GTFS file.';
  if (!file.name.toLowerCase().endsWith('.zip')) {
    return 'File could not be read. The old data was kept.';
  }
  return '';
}

// Import Data screen: choose an agency and upload its GTFS file.
export default function ImportData({ onOpenReview }) {
  const [agency, setAgency] = useState('');
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [uploadResult, setUploadResult] = useState(null);
  const [uploading, setUploading] = useState(false);

  async function handleUpload(event) {
    event.preventDefault();
    setError('');
    setUploadResult(null);

    const problem = checkBeforeUpload(agency, file);
    if (problem) {
      setError(problem);
      return;
    }

    const form = new FormData();
    form.append('agency', agency);
    form.append('file', file);

    setUploading(true);
    try {
      const response = await fetch(UPLOAD_URL, { method: 'POST', body: form });
      const data = await response.json().catch(() => ({}));

      if (response.ok) {
        setUploadResult({
          recordsImported: totalRecords(data),
          fareSnapshotComplete: data.fareSnapshotComplete,
        });
      } else {
        setError(
          ERROR_MESSAGES[data.code] ||
            'File could not be read. The old data was kept.',
        );
      }
    } catch {
      setError('Could not reach the server. Try again.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="import-data">
      <h2>Import Agency Data</h2>

      <form onSubmit={handleUpload}>
        <label>
          Agency
          <select value={agency} onChange={(e) => setAgency(e.target.value)}>
            <option value="">Choose an agency</option>
            {AGENCIES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>

        <label>
          GTFS file
          <input
            type="file"
            accept=".zip"
            onChange={(e) => setFile(e.target.files[0] || null)}
          />
        </label>

        <button type="submit" disabled={uploading}>
          {uploading ? 'Uploading…' : 'Upload'}
        </button>
      </form>

      {error && <p className="message error">✖ {error}</p>}

      {uploadResult && (
        <>
          <p className="message success">
            ✔ {uploadResult.recordsImported}{' '}
            {uploadResult.fareSnapshotComplete === false
              ? 'schedule records staged. Open Review Updates to publish them.'
              : 'records imported. The changes are waiting in Review Updates.'}
          </p>
          {uploadResult.fareSnapshotComplete === false && <NoFareDataNotice />}
          {onOpenReview && (
            <button
              type="button"
              className="open-review"
              onClick={onOpenReview}
            >
              Go to Review Updates →
            </button>
          )}
        </>
      )}

      <AgencyLastUpdated />
    </div>
  );
}
