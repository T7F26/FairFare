import FareTests from './FareTests.jsx';
import { getAuthMessage } from './saveRouteMessages.js';
import GuestSavedRoutes from './GuestSavedRoutes.jsx';
import { useState } from 'react';
import ImportData from './ImportData.jsx';
import MainScreen from './MainScreen.jsx';
import ReviewUpdates from './ReviewUpdates.jsx';
import RiderCategories from './RiderCategories.jsx';
import RiderProfile from './RiderProfile.jsx';
import SavedRoutes from './SavedRoutes.jsx';
import TripSearch from './TripSearch.jsx';
import './LoginScreen.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
const AUTH_TOKEN_KEY = 'fairfare_auth_token';
const AUTH_EMAIL_KEY = 'fairfare_auth_email';

// Main app: the navigation bar and which screen is shown.
function App() {
  // The app opens on the Main Screen (#50). "Continue as guest" opens Find your trip.
  const [view, setView] = useState('main');
  const [screen, setScreen] = useState('import');
  // True once the rider chose "Continue as guest", for the other guest tasks to use.
  const [isGuest, setIsGuest] = useState(false);
  const [savedTrip, setSavedTrip] = useState(null);

  const [authToken, setAuthToken] = useState(
    () => localStorage.getItem(AUTH_TOKEN_KEY) || '',
  );
  const [authEmail, setAuthEmail] = useState(
    () => localStorage.getItem(AUTH_EMAIL_KEY) || '',
  );
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authStatus, setAuthStatus] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const isLoggedIn = Boolean(authToken);

  function saveSession(token, email) {
    localStorage.setItem(AUTH_TOKEN_KEY, token);
    if (email) {
      localStorage.setItem(AUTH_EMAIL_KEY, email);
      setAuthEmail(email);
    }
    setAuthToken(token);
  }

  function clearSession() {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_EMAIL_KEY);
    setAuthToken('');
    setAuthEmail('');
  }

  // Opens Find your trip without a saved trip, so it does not search on its own (#320).
  // Only "Search again" opens it with a saved trip.
  function openTripSearch() {
    setSavedTrip(null);
    setView('rider');
  }

  function handleSearchAgain(route) {
    setSavedTrip({
      start: {
        name: route.start_name,
        lat: Number(route.start_lat),
        lon: Number(route.start_lon),
      },
      end: {
        name: route.end_name,
        lat: Number(route.end_lat),
        lon: Number(route.end_lon),
      },
    });
    setView('rider');
  }

  async function handleLogin(event) {
    event.preventDefault();
    setAuthError('');
    setAuthStatus('');
    const emptyMessage = getAuthMessage(
      null,
      loginEmail,
      loginPassword,
      'login',
    );
    if (emptyMessage) {
      setAuthError(emptyMessage);
      return;
    }
    setAuthSubmitting(true);
    try {
      const response = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: loginEmail.trim(),
          password: loginPassword,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          getAuthMessage(response.status, loginEmail, loginPassword, 'login') ||
            data.error ||
            'Log in failed.',
        );
      }
      saveSession(data.token, data.email || loginEmail.trim());
      setLoginPassword('');
      setAuthStatus('Logged in.');
      openTripSearch();
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleSignup() {
    setAuthError('');
    setAuthStatus('');
    const trimmedEmail = loginEmail.trim();
    if (!trimmedEmail || !loginPassword) {
      setAuthError(getAuthMessage(null, loginEmail, loginPassword, 'signup'));
      return;
    }
    setAuthSubmitting(true);
    try {
      const signupRes = await fetch(`${API_URL}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmedEmail, password: loginPassword }),
      });
      const signupData = await signupRes.json().catch(() => ({}));
      if (!signupRes.ok) {
        throw new Error(
          getAuthMessage(
            signupRes.status,
            loginEmail,
            loginPassword,
            'signup',
          ) ||
            signupData.error ||
            'Sign up failed.',
        );
      }

      const loginRes = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmedEmail, password: loginPassword }),
      });
      const loginData = await loginRes.json().catch(() => ({}));
      if (loginRes.ok && loginData.token) {
        saveSession(loginData.token, loginData.email || trimmedEmail);
        setLoginPassword('');
        setAuthStatus('Account created and logged in.');
        openTripSearch();
      } else {
        setAuthStatus('Account created. You can log in now.');
      }
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleLogout() {
    setAuthError('');
    setAuthStatus('');
    const currentToken = authToken || localStorage.getItem(AUTH_TOKEN_KEY);
    try {
      if (currentToken) {
        await fetch(`${API_URL}/api/auth/logout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${currentToken}` },
        });
      }
    } catch {
      // Clear local session even if the network request fails.
    } finally {
      clearSession();
      setSavedTrip(null);
      // Saved Routes needs a login, so leave it when logging out.
      if (view === 'login' || view === 'saved') {
        setView('main');
      }
    }
  }

  // The same menu is shown on every screen, so riders and admins can reach any part of the app.
  const menu = (
    <nav className="app-nav" aria-label="FairFare menu">
      <span className="app-nav-brand">FairFare</span>
      <MenuButton current={view === 'main'} onClick={() => setView('main')}>
        Home
      </MenuButton>
      <MenuButton current={view === 'rider'} onClick={openTripSearch}>
        Find a trip
      </MenuButton>
      <MenuButton
        current={view === 'profile'}
        onClick={() => {
          setIsGuest(false);
          setView('profile');
        }}
      >
        My Profile
      </MenuButton>
      <MenuButton current={view === 'admin'} onClick={() => setView('admin')}>
        Admin
      </MenuButton>
      {/* Saved Routes is only for logged-in riders (See Saved Routes story, #312). */}
      {isLoggedIn && (
        <MenuButton current={view === 'saved'} onClick={() => setView('saved')}>
          Saved Routes
        </MenuButton>
      )}
      {isLoggedIn ? (
        <button type="button" onClick={handleLogout}>
          Log out
        </button>
      ) : (
        <MenuButton
          current={view === 'login'}
          onClick={() => {
            setAuthError('');
            setAuthStatus('');
            setView('login');
          }}
        >
          Log in
        </MenuButton>
      )}
    </nav>
  );

  if (view === 'login') {
    return (
      <>
        {menu}
        <main>
          <section className="login-screen">
            <h1>Log in</h1>
            {authEmail && <p className="subtitle">Signed in as {authEmail}</p>}
            <form onSubmit={handleLogin}>
              <label htmlFor="auth-email">
                Email
                <input
                  id="auth-email"
                  type="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  required
                />
              </label>
              <label htmlFor="auth-password">
                Password
                <input
                  id="auth-password"
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  required
                />
              </label>
              <div className="row-actions">
                <button type="submit" disabled={authSubmitting}>
                  Log in
                </button>
                <button
                  type="button"
                  disabled={authSubmitting}
                  onClick={handleSignup}
                >
                  Sign up
                </button>
              </div>
              {authError && <p role="alert">{authError}</p>}
              {authStatus && <p className="status-message">{authStatus}</p>}
            </form>
          </section>
        </main>
      </>
    );
  }

  // Main Screen
  if (view === 'main') {
    return (
      <>
        {menu}
        <MainScreen
          onContinueAsGuest={() => {
            setIsGuest(true);
            openTripSearch();
          }}
          onOpenProfile={() => {
            setIsGuest(false);
            setView('profile');
          }}
        />
      </>
    );
  }

  // Rider Profile screen (Select Rider Category story)
  if (view === 'profile') {
    return (
      <>
        {menu}
        <RiderProfile
          onFindTrip={() => {
            setIsGuest(false);
            openTripSearch();
          }}
        />
      </>
    );
  }

  // Saved Routes screen (See Saved Routes story)
  if (view === 'saved') {
    return (
      <>
        {menu}
        {isLoggedIn ? (
          <SavedRoutes
            authToken={authToken}
            onSearchAgain={handleSearchAgain}
          />
        ) : (
          <section className="saved-routes">
            <h1>Saved Routes</h1>
            <p className="saved-routes-note">
              Log in to see your saved routes.
            </p>
          </section>
        )}
      </>
    );
  }

  // Rider screen
  if (view === 'rider') {
    return (
      <>
        {menu}
        {isGuest && !isLoggedIn && <GuestSavedRoutes />}
        <TripSearch
          isGuest={isGuest}
          authToken={authToken}
          savedTrip={savedTrip}
        />
        {/* Route Results Screen - Issue #69 */}
      </>
    );
  }

  // Admin screens: the main menu, then the admin tabs
  return (
    <>
      {menu}
      <nav className="admin-nav" aria-label="Admin pages">
        <button
          type="button"
          onClick={() => setScreen('import')}
          disabled={screen === 'import'}
        >
          Import Data
        </button>
        <button
          type="button"
          onClick={() => setScreen('review')}
          disabled={screen === 'review'}
        >
          Review Updates
        </button>
        <button
          type="button"
          onClick={() => setScreen('fare-tests')}
          disabled={screen === 'fare-tests'}
        >
          Fare Tests
        </button>
        <button
          type="button"
          onClick={() => setScreen('categories')}
          disabled={screen === 'categories'}
        >
          Rider Categories
        </button>
      </nav>

      {screen === 'import' && (
        <ImportData onOpenReview={() => setScreen('review')} />
      )}

      {screen === 'review' && (
        <ReviewUpdates onBackToImport={() => setScreen('import')} />
      )}

      {screen === 'fare-tests' && <FareTests />}

      {screen === 'categories' && <RiderCategories />}
    </>
  );
}

// One button in the main menu; the current page is marked for screen readers and styled in blue.
function MenuButton({ current, onClick, children }) {
  return (
    <button
      type="button"
      className={current ? 'app-nav-current' : undefined}
      aria-current={current ? 'page' : undefined}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export default App;
