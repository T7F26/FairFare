import { useState } from 'react';

// Saved Routes button for guests: shows "Log in to save routes".
export default function GuestSavedRoutes() {
  const [showPopup, setShowPopup] = useState(false);

  return (
    <div>
      <button type="button" onClick={() => setShowPopup(true)}>
        Saved Routes
      </button>

      {showPopup && (
        <div role="dialog" aria-modal="true" aria-label="Login required">
          <h2>Log in to save routes</h2>
          <p>Please log in to save your routes.</p>
          <button type="button" onClick={() => setShowPopup(false)}>
            Close
          </button>
        </div>
      )}
    </div>
  );
}
