// Main Screen (Continue as Guest story, task #50).
// The first screen a rider sees. "Continue as guest" opens Find your trip without an account.
import './MainScreen.css';

// Welcome screen with "Continue as guest" and the profile link.
export default function MainScreen({ onContinueAsGuest, onOpenProfile }) {
  return (
    <section className="main-screen">
      <h1>Welcome to FairFare</h1>
      <p className="main-screen-intro">
        Compare transit fares across the TTC, GO Transit, MiWay, YRT, Brampton
        Transit and Durham Region Transit.
      </p>

      <button
        type="button"
        className="continue-as-guest"
        onClick={onContinueAsGuest}
      >
        Continue as guest
      </button>
      <p className="main-screen-note">
        No account needed. Search trips right away.
      </p>

      {onOpenProfile && (
        <button
          type="button"
          className="continue-as-guest main-screen-profile"
          onClick={onOpenProfile}
        >
          Rider Profile
        </button>
      )}
    </section>
  );
}
