// Table of the six agencies and their last-updated dates, shown on Import Data
// under the upload form (See Last-Updated Date story, task #258).
import { useEffect, useState } from 'react';
import {
  buildAgencyDates,
  formatLastUpdated,
  isOutOfDate,
} from './lastUpdated.js';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
export const LAST_UPDATED_URL = `${API_URL}/api/admin/agencies`;

// Review Updates sends this event after a successful publish, so the table reloads.
export const FARES_PUBLISHED_EVENT = 'fairfare:fares-published';

// Import Data table: each agency with its last-updated date, marked "Out of date" after 30 days.
export default function AgencyLastUpdated() {
  const [agencies, setAgencies] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let isCurrent = true;

    async function load() {
      try {
        const response = await fetch(LAST_UPDATED_URL);
        if (!response || !response.ok) throw new Error('Could not load');
        const data = await response.json();
        if (!isCurrent) return;
        setAgencies(buildAgencyDates(data));
        setError('');
      } catch {
        if (!isCurrent) return;
        setAgencies(null);
        setError('Last-updated dates could not be loaded. Try again later.');
      }
    }

    load();
    window.addEventListener(FARES_PUBLISHED_EVENT, load);
    return () => {
      isCurrent = false;
      window.removeEventListener(FARES_PUBLISHED_EVENT, load);
    };
  }, []);

  return (
    <section className="last-updated" aria-labelledby="last-updated-heading">
      <h3 id="last-updated-heading">Last updated</h3>

      {error && <p className="message error">✖ {error}</p>}
      {!error && !agencies && <p>Loading last-updated dates…</p>}

      {agencies && (
        <table className="last-updated-table">
          <thead>
            <tr>
              <th scope="col">Agency</th>
              <th scope="col">Last updated</th>
            </tr>
          </thead>
          <tbody>
            {agencies.map((agency) => (
              <tr key={agency.id}>
                <td>{agency.name}</td>
                <td>
                  {formatLastUpdated(agency.lastUpdated)}
                  {isOutOfDate(agency.lastUpdated) && (
                    <strong className="out-of-date"> Out of date</strong>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
