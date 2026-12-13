import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App.jsx';
import RouteDetails from './RouteDetails.jsx';

const TOKEN_KEY = 'fairfare_auth_token';
const EMAIL_KEY = 'fairfare_auth_email';
const token = 'save-route-test-token';
const credentials = {
  email: 'rider@example.test',
  password: 'disposable-test-password',
};
const startStop = {
  stop_id: 'fixture-start',
  stop_name: 'Union Station',
  stop_lat: 43.6452,
  stop_lon: -79.3806,
};
const endStop = {
  stop_id: 'fixture-end',
  stop_name: 'Museum Station',
  stop_lat: 43.6672,
  stop_lon: -79.3937,
};
const route = {
  agency_1: 'ttc',
  route_1: '1',
  type_1: 'Subway train',
  start_stop_name: 'Union Northbound Platform',
  end_stop_name: 'Museum Northbound Platform',
  depart_1: '10:00:00',
  arrive_1: '10:12:00',
  total_fare: 3.3,
  travel_time_minutes: 12,
};
const favoritesPath = '/api/favorites';
const fetchMock = vi.fn();
let originalAuthValues;

beforeEach(() => {
  originalAuthValues = [TOKEN_KEY, EMAIL_KEY].map((key) => [
    key,
    localStorage.getItem(key),
  ]);
  for (const [key] of originalAuthValues) localStorage.removeItem(key);

  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname.endsWith('/api/rider-categories')) {
      return Response.json([{ category_id: 1, category_name: 'Adult' }]);
    }
    if (pathname.endsWith('/api/stops/search')) {
      const query = searchParams.get('q').toLowerCase();
      return Response.json(
        [startStop, endStop].filter(({ stop_name }) =>
          stop_name.toLowerCase().startsWith(query),
        ),
      );
    }
    if (pathname.endsWith('/api/search/routes'))
      return Response.json({ routes: [route] });
    if (
      pathname.startsWith('/geocoding/v5/mapbox.places/') ||
      pathname === '/search/searchbox/v1/forward'
    ) {
      return Response.json({ features: [] });
    }
    throw new Error('Unexpected network call in Save Route test');
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const [key, value] of originalAuthValues) {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  }
});

function requestsTo(path) {
  return fetchMock.mock.calls
    .filter(([url]) => new URL(url).pathname === path)
    .map(([, request]) => request);
}

function mockResponses(responses) {
  const defaultFetch = fetchMock.getMockImplementation();
  fetchMock.mockImplementation(async (url, request) => {
    const respond = responses[new URL(url).pathname];
    return respond ? respond() : defaultFetch(url, request);
  });
}

const menu = () =>
  within(screen.getByRole('navigation', { name: 'FairFare menu' }));
const saveButton = () =>
  screen.getByRole('button', { name: 'Save route', exact: true });

async function openLogin(user) {
  await user.click(menu().getByRole('button', { name: 'Log in', exact: true }));
  return within(
    screen
      .getByRole('heading', { name: 'Log in', exact: true })
      .closest('section'),
  );
}

async function enterCredentials(user, login) {
  await user.type(login.getByLabelText('Email'), credentials.email);
  await user.type(login.getByLabelText('Password'), credentials.password);
}

async function selectTrip(user) {
  await user.type(screen.getByLabelText('From'), 'Union');
  await user.click(
    await screen.findByText(startStop.stop_name, { exact: true }),
  );
  await user.type(screen.getByLabelText('To'), 'Museum');
  await user.click(await screen.findByText(endStop.stop_name, { exact: true }));
  await user.click(screen.getByRole('button', { name: 'Search', exact: true }));
  await user.click(await screen.findByRole('button', { name: 'Select Route' }));
  expect(
    screen.getByRole('heading', { name: 'Route Details' }),
  ).toBeInTheDocument();
}

describe('Save Route authentication flow (#308)', () => {
  it('opens the guest login form, stores the session on login, and retires it on logout', async () => {
    const user = userEvent.setup();
    mockResponses({
      '/api/auth/login': () =>
        Response.json({ token, user_id: 1, email: credentials.email }),
      '/api/auth/logout': () => new Response(null, { status: 204 }),
    });
    render(<App />);
    expect(
      menu().queryByRole('button', { name: 'Log out' }),
    ).not.toBeInTheDocument();

    const login = await openLogin(user);
    expect(login.getByLabelText('Email')).toHaveAttribute('type', 'email');
    expect(login.getByLabelText('Password')).toHaveAttribute(
      'type',
      'password',
    );
    expect(login.getByRole('button', { name: 'Sign up' })).toBeEnabled();
    await enterCredentials(user, login);
    await user.click(login.getByRole('button', { name: 'Log in' }));

    expect(
      await menu().findByRole('button', { name: 'Log out' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Find your trip' }),
    ).toBeInTheDocument();
    expect(localStorage.getItem(TOKEN_KEY)).toBe(token);
    expect(localStorage.getItem(EMAIL_KEY)).toBe(credentials.email);
    const [loginRequest] = requestsTo('/api/auth/login');
    expect(loginRequest.method).toBe('POST');
    expect(JSON.parse(loginRequest.body)).toEqual(credentials);

    await user.click(menu().getByRole('button', { name: 'Log out' }));

    expect(
      await menu().findByRole('button', { name: 'Log in' }),
    ).toBeInTheDocument();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(localStorage.getItem(EMAIL_KEY)).toBeNull();
    expect(requestsTo('/api/auth/logout')).toEqual([
      { method: 'POST', headers: { Authorization: `Bearer ${token}` } },
    ]);
  });

  it('automatically logs in after the registration endpoint succeeds', async () => {
    const user = userEvent.setup();
    mockResponses({
      '/api/auth/signup': () =>
        Response.json(
          { user_id: 1, email: credentials.email, username: credentials.email },
          { status: 201 },
        ),
      '/api/auth/login': () =>
        Response.json({ token, user_id: 1, email: credentials.email }),
    });
    render(<App />);
    const login = await openLogin(user);
    await enterCredentials(user, login);

    await user.click(login.getByRole('button', { name: 'Sign up' }));

    expect(
      await menu().findByRole('button', { name: 'Log out' }),
    ).toBeInTheDocument();
    expect(localStorage.getItem(TOKEN_KEY)).toBe(token);
    expect(localStorage.getItem(EMAIL_KEY)).toBe(credentials.email);
    const authRequests = fetchMock.mock.calls
      .map(([url, request]) => [new URL(url).pathname, request])
      .filter(([path]) => path.startsWith('/api/auth/'));
    expect(
      authRequests.map(([path, request]) => [
        path,
        request.method,
        JSON.parse(request.body),
      ]),
    ).toEqual([
      ['/api/auth/signup', 'POST', credentials],
      ['/api/auth/login', 'POST', credentials],
    ]);
  });

  it.each([
    ['Log in', '/api/auth/login', 401, 'Wrong email or password'],
    ['Sign up', '/api/auth/signup', 409, 'This email is already registered'],
  ])(
    'shows the server error for a failed %s without starting a session',
    async (action, path, status, error) => {
      const user = userEvent.setup();
      mockResponses({ [path]: () => Response.json({ error }, { status }) });
      render(<App />);
      const login = await openLogin(user);
      await enterCredentials(user, login);
      await user.click(
        login.getByRole('button', { name: action, exact: true }),
      );

      expect(await login.findByRole('alert')).toHaveTextContent(error);
      expect(requestsTo(path)).toHaveLength(1);
      if (action === 'Sign up')
        expect(requestsTo('/api/auth/login')).toHaveLength(0);
      expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
      expect(
        menu().queryByRole('button', { name: 'Log out' }),
      ).not.toBeInTheDocument();
    },
  );

  it('requires both credentials and sends no requests when either action is clicked with blank fields', async () => {
    const user = userEvent.setup();
    render(<App />);
    const login = await openLogin(user);

    expect(login.getByLabelText('Email')).toBeRequired();
    expect(login.getByLabelText('Password')).toBeRequired();
    await user.click(login.getByRole('button', { name: 'Log in' }));
    await user.click(login.getByRole('button', { name: 'Sign up' }));

    expect(login.getByRole('alert')).toHaveTextContent(/email and password/i);
    expect(requestsTo('/api/auth/login')).toHaveLength(0);
    expect(requestsTo('/api/auth/signup')).toHaveLength(0);
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });
});

describe('Save Route interactions (#308)', () => {
  it('sends the selected locations and bearer token, then replaces success with the duplicate message', async () => {
    const user = userEvent.setup();
    const payload = {
      start_name: startStop.stop_name,
      start_lat: startStop.stop_lat,
      start_lon: startStop.stop_lon,
      end_name: endStop.stop_name,
      end_lat: endStop.stop_lat,
      end_lon: endStop.stop_lon,
    };
    const respond = vi
      .fn()
      .mockImplementationOnce(() =>
        Response.json(
          { journey_id: 1, user_id: 1, ...payload },
          { status: 201 },
        ),
      )
      .mockImplementationOnce(() =>
        Response.json(
          { error: 'This route is already saved' },
          { status: 409 },
        ),
      );
    mockResponses({ [favoritesPath]: respond });
    localStorage.setItem(TOKEN_KEY, token);
    render(<App />);
    await user.click(menu().getByRole('button', { name: 'Find a trip' }));
    await selectTrip(user);

    await user.click(saveButton());

    expect(await screen.findByRole('status')).toHaveTextContent('Route saved');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    const expectedRequest = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    };
    expect(requestsTo(favoritesPath)).toEqual([expectedRequest]);

    await user.click(saveButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This route is already saved',
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(requestsTo(favoritesPath)).toEqual([
      expectedRequest,
      expectedRequest,
    ]);
  });

  it('blocks saving as a guest and still provides the existing Saved Routes login dialog', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Continue as guest' }));
    await selectTrip(user);

    await user.click(saveButton());

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Log in to save routes',
    );
    expect(requestsTo(favoritesPath)).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Saved Routes' }));
    const dialog = screen.getByRole('dialog', { name: 'Login required' });
    expect(
      within(dialog).getByRole('heading', { name: 'Log in to save routes' }),
    ).toBeVisible();
    expect(requestsTo(favoritesPath)).toHaveLength(0);
  });

  it.each([
    [
      'HTTP error',
      () => Response.json({ error: 'Could not save route.' }, { status: 500 }),
      'Could not save route.',
    ],
    [
      'network error',
      () => Promise.reject(new Error('Network unavailable')),
      'Network unavailable',
    ],
  ])('shows an %s without reporting success', async (_kind, respond, error) => {
    const user = userEvent.setup();
    mockResponses({ [favoritesPath]: respond });
    render(
      <RouteDetails
        route={route}
        authToken={token}
        startPoint={{
          name: startStop.stop_name,
          lat: startStop.stop_lat,
          lon: startStop.stop_lon,
        }}
        endPoint={{
          name: endStop.stop_name,
          lat: endStop.stop_lat,
          lon: endStop.stop_lon,
        }}
      />,
    );

    await user.click(saveButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(error);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
    expect(requestsTo(favoritesPath)).toHaveLength(1);
  });
});
