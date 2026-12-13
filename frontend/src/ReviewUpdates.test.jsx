import { StrictMode } from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import App from './App.jsx';
import ReviewUpdates from './ReviewUpdates.jsx';
import {
  MISSING_REJECT_REASON_MESSAGE,
  formatRejectResultMessage,
  validateRejectReason,
} from './reviewUpdatesHelpers.js';

const fetchMock = vi.fn();
const adultFare = {
  fare_id: 'miway_adult/presto',
  agency_id: 'miway',
  old_price: '3.10',
  new_price: '3.50',
  status: 'waiting',
};
const youthFare = {
  fare_id: 'miway_youth',
  agency_id: 'miway',
  old_price: '2.25',
  new_price: '2.50',
  status: 'waiting',
};

function fareChangesResponse(changes, metadata = {}) {
  return Response.json({
    agencyId: 'miway',
    agencyName: 'MiWay',
    uploadedAt: '2026-11-04T02:30:00.000Z',
    fareSnapshotComplete: true,
    scheduleImportId: null,
    ...metadata,
    count: changes.length,
    changes,
  });
}

function noPendingImportResponse() {
  return fareChangesResponse([], {
    agencyId: null,
    agencyName: null,
    uploadedAt: null,
    fareSnapshotComplete: null,
  });
}

async function renderFareChanges(changes) {
  fetchMock.mockResolvedValueOnce(fareChangesResponse(changes));
  render(<ReviewUpdates />);
  await screen.findByRole('table');
}

function expectSummary(text) {
  const summary = screen.getByText(
    (_content, element) =>
      element?.tagName === 'P' &&
      element.classList.contains('summary') &&
      element.textContent?.replace(/\s+/g, ' ').trim() === text,
  );
  expect(summary).toBeInTheDocument();
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Reject Fare Change persistence (Issue #252)', () => {
  it('loads a saved rejection and its reason without saving it again', async () => {
    await renderFareChanges([
      { ...adultFare, status: 'rejected', reason: 'Incorrect fare amount' },
      youthFare,
    ]);

    const rejectedRow = within(
      screen
        .getByRole('cell', { name: adultFare.fare_id, exact: true })
        .closest('tr'),
    );
    expect(
      rejectedRow.getByRole('cell', {
        name: /rejected.*reason:\s*incorrect fare amount/i,
      }),
    ).toBeInTheDocument();
    expect(rejectedRow.getByRole('button', { name: 'Undo' })).toBeEnabled();

    const waitingRow = within(
      screen
        .getByRole('cell', { name: youthFare.fare_id, exact: true })
        .closest('tr'),
    );
    expect(
      waitingRow.getByRole('cell', { name: 'Waiting for review' }),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(new Request(...fetchMock.mock.calls[0]).method).toBe('GET');
  });
});

describe('Review Updates before approval', () => {
  it('loads multiple pending changes with a single read-only request', async () => {
    fetchMock.mockResolvedValueOnce(
      fareChangesResponse([
        { ...adultFare, rider_category_name: 'Adult' },
        {
          ...youthFare,
          old_price: null,
          new_price: '0.00',
          rider_category_name: 'Youth',
        },
        {
          fare_id: 'miway_senior',
          agency_id: 'miway',
          old_price: '2.00',
          new_price: null,
        },
      ]),
    );

    render(<ReviewUpdates />);
    expect(screen.getByText('Loading fare changes…')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Review updates' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('No fare changes in this import.'),
    ).not.toBeInTheDocument();

    const table = await screen.findByRole('table');
    // An upload shortly after UTC midnight still belongs to the previous Toronto date.
    expect(
      screen.getByRole('heading', {
        name: 'Review updates – MiWay (imported Nov 3, 2026)',
      }),
    ).toBeInTheDocument();
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((header) => header.textContent);
    expect(headers.slice(0, 2)).toEqual(['Fare', 'Rider category']);

    const rows = within(table).getAllByRole('row').slice(1);
    const fareDetails = rows.map((row) =>
      within(row)
        .getAllByRole('cell')
        .slice(0, 5)
        .map((cell) => cell.textContent),
    );
    expect(fareDetails).toEqual([
      [adultFare.fare_id, 'Adult', 'MiWay', '$3.10', '$3.50'],
      [youthFare.fare_id, 'Youth', 'MiWay', '—', '$0.00'],
      ['miway_senior', 'Adult', 'MiWay', '$2.00', '—'],
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [input, options] = fetchMock.mock.calls[0];
    const request = new Request(input, options);
    expect(new URL(request.url).pathname).toMatch(
      /\/api\/admin\/fare-changes$/,
    );
    expect(request.method).toBe('GET');
  });

  it.each([null, '', '   '])(
    'uses Adult for a blank rider category (%j)',
    async (category) => {
      await renderFareChanges([
        { ...youthFare, rider_category_name: category },
      ]);

      expect(
        screen.getByRole('cell', { name: 'Adult', exact: true }),
      ).toBeInTheDocument();
    },
  );

  it('shows the empty state when the pending import has no fare changes', async () => {
    fetchMock.mockResolvedValueOnce(fareChangesResponse([]));

    render(<ReviewUpdates />);

    expect(
      await screen.findByText('No fare changes in this import.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('Loading fare changes…')).not.toBeInTheDocument();
  });

  it.each([
    ['an empty list', []],
    [
      'a stale approved removal',
      [
        {
          ...adultFare,
          changed_type: 'Fare removed',
          new_price: null,
          status: 'approved',
        },
      ],
    ],
  ])('warns about missing fare data and hides %s', async (_case, changes) => {
    fetchMock.mockResolvedValueOnce(
      fareChangesResponse(changes, { fareSnapshotComplete: false }),
    );

    render(<ReviewUpdates onBackToImport={vi.fn()} />);

    expect(
      await screen.findByText(
        'This file has no fare data, so fares were not changed.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        name: 'Review updates – MiWay (imported Nov 3, 2026)',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '← Back to Import Data' }),
    ).toBeEnabled();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /publish/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText('No fare changes in this import.'),
    ).not.toBeInTheDocument();
  });

  it('shows a separate state when there is no pending import', async () => {
    fetchMock.mockResolvedValueOnce(noPendingImportResponse());

    render(<ReviewUpdates />);

    expect(
      await screen.findByText('No pending import to review.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Review updates' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Publish schedule data' }),
    ).not.toBeInTheDocument();
  });

  it.each([
    [{ agencyName: null }, 'Review updates'],
    [
      {
        agencyId: 'brampton_transit',
        agencyName: 'Brampton Transit',
        uploadedAt: null,
      },
      'Review updates – Brampton Transit',
    ],
    [{ uploadedAt: 'invalid' }, 'Review updates – MiWay'],
  ])(
    'handles missing or invalid import metadata %#',
    async (metadata, heading) => {
      fetchMock.mockResolvedValueOnce(fareChangesResponse([], metadata));

      render(<ReviewUpdates />);

      expect(
        await screen.findByText('No fare changes in this import.'),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { name: heading, exact: true }),
      ).toBeInTheDocument();
    },
  );

  it('returns to Import Data from the Review Updates screen', async () => {
    const user = userEvent.setup();
    // The app opens on the Main Screen (#50). Import Data loads the last-updated dates (#258)
    // and Review Updates loads the pending import, so each gets its own answer.
    fetchMock.mockImplementation((url) =>
      Promise.resolve(
        String(url).includes('/api/admin/agencies')
          ? Response.json([])
          : noPendingImportResponse(),
      ),
    );
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Admin' }));
    expect(
      screen.getByRole('heading', { name: 'Import Agency Data' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Review Updates' }));
    expect(
      await screen.findByText('No pending import to review.'),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: '← Back to Import Data' }),
    );

    expect(
      screen.getByRole('heading', { name: 'Import Agency Data' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Review updates' }),
    ).not.toBeInTheDocument();
  });

  it.each([
    [
      'an HTTP error',
      () => Promise.resolve(new Response(null, { status: 500 })),
    ],
    [
      'a network error',
      () => Promise.reject(new TypeError('Network unavailable')),
    ],
    ['invalid JSON', () => Promise.resolve(new Response('{'))],
  ])('shows a load error for %s', async (_case, respond) => {
    fetchMock.mockImplementationOnce(respond);

    render(<ReviewUpdates />);

    expect(
      await screen.findByText(/Could not load fare changes/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(
      screen.queryByText('No fare changes in this import.'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Loading fare changes…')).not.toBeInTheDocument();
  });
});

describe('Publish schedule data (Issue #394)', () => {
  const importId = '5a4dc591-a2ca-4320-88b6-8412dcd67e65';
  const replacementId = 'cd3717b0-38c7-49f0-840d-13e4b3624fd4';
  const scheduleButton = 'Publish schedule data';

  function scheduleResponse(scheduleImportId = importId) {
    return fareChangesResponse([], {
      fareSnapshotComplete: false,
      scheduleImportId,
    });
  }

  async function showSchedule() {
    fetchMock.mockResolvedValueOnce(scheduleResponse());
    render(<ReviewUpdates />);
    return screen.findByRole('button', { name: scheduleButton });
  }

  it('publishes the reviewed import once and refreshes after confirmed success', async () => {
    const user = userEvent.setup();
    const button = await showSchedule();
    const publish = Promise.withResolvers();
    const refresh = Promise.withResolvers();
    fetchMock
      .mockReturnValueOnce(publish.promise)
      .mockReturnValueOnce(refresh.promise);

    expect(
      screen.getByText(
        'This file has no fare data, so fares were not changed.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Publish approved changes' }),
    ).not.toBeInTheDocument();
    await user.dblClick(button);

    const publishingButton = screen.getByRole('button', {
      name: 'Publishing…',
    });
    expect(publishingButton).toBeDisabled();
    expect(
      screen.queryByText('Schedule data published.'),
    ).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [initial, publishCall] = fetchMock.mock.calls.map(
      (call) => new Request(...call),
    );
    expect(new URL(publishCall.url).pathname).toBe(
      '/api/admin/schedules/publish',
    );
    expect(publishCall.method).toBe('POST');
    expect(publishCall.headers.get('content-type')).toBe('application/json');
    expect(await publishCall.json()).toEqual({ importId });

    publish.resolve(Response.json({ status: 'published', agencyId: 'miway' }));
    expect(await screen.findByText('Schedule data published.')).toHaveAttribute(
      'role',
      'status',
    );
    expect(publishingButton).toBeDisabled();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const refreshCall = new Request(...fetchMock.mock.calls[2]);
    expect(refreshCall.method).toBe('GET');
    expect(refreshCall.url).toBe(initial.url);

    refresh.resolve(noPendingImportResponse());
    expect(
      await screen.findByText('No pending import to review.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: scheduleButton }),
    ).not.toBeInTheDocument();
  });

  it.each([404, 409])(
    'refreshes an unavailable import (%i) without automatically publishing another one',
    async (status) => {
      const user = userEvent.setup();
      const button = await showSchedule();
      fetchMock
        .mockResolvedValueOnce(new Response(null, { status }))
        .mockResolvedValueOnce(scheduleResponse(replacementId));

      await user.click(button);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'This schedule import is no longer available to publish.',
      );
      expect(
        screen.queryByText('Schedule data published.'),
      ).not.toBeInTheDocument();
      const replacementButton = await screen.findByRole('button', {
        name: scheduleButton,
      });
      expect(replacementButton).toBeEnabled();
      expect(fetchMock).toHaveBeenCalledTimes(3);

      fetchMock
        .mockResolvedValueOnce(
          Response.json({ status: 'published', agencyId: 'miway' }),
        )
        .mockResolvedValueOnce(noPendingImportResponse());
      await user.click(replacementButton);
      expect(
        await screen.findByText('No pending import to review.'),
      ).toBeInTheDocument();
      expect(await new Request(...fetchMock.mock.calls[3]).json()).toEqual({
        importId: replacementId,
      });
    },
  );

  it.each([
    ['a server failure', () => new Response(null, { status: 500 })],
    [
      'a network failure',
      () => Promise.reject(new TypeError('Network unavailable')),
    ],
    [
      'an unconfirmed successful response',
      () => Response.json({ status: 'pending_review' }),
    ],
  ])('shows an error after %s', async (_case, respond) => {
    const user = userEvent.setup();
    const button = await showSchedule();
    fetchMock.mockImplementationOnce(respond);

    await user.click(button);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not publish schedule data. Try again.',
    );
    expect(
      screen.queryByText('Schedule data published.'),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: scheduleButton })).toBeEnabled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('Approve Fare Change (Issue #30)', () => {
  function fareRow(fareId) {
    return within(
      screen.getByRole('cell', { name: fareId, exact: true }).closest('tr'),
    );
  }

  function mockSavedStatus(fare, status, allApproved) {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        fare_id: fare.fare_id,
        agency_id: fare.agency_id,
        status,
        allApproved,
      }),
    );
  }

  async function expectStatusRequest(fareId, status) {
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [listCall, patchCall] = fetchMock.mock.calls;
    const listRequest = new Request(...listCall);
    const patchRequest = new Request(...patchCall);
    expect(patchRequest.url).toBe(
      `${listRequest.url}/${encodeURIComponent(fareId)}/status`,
    );
    expect(patchRequest.method).toBe('PATCH');
    expect(patchRequest.headers.get('content-type')).toBe('application/json');
    expect(await patchRequest.json()).toEqual({ status });
  }

  it('saves an approval and displays the approved status after confirmation', async () => {
    const user = userEvent.setup();
    await renderFareChanges([adultFare]);
    mockSavedStatus(adultFare, 'approved', true);
    const row = fareRow(adultFare.fare_id);
    expect(
      row.getByRole('cell', { name: 'Waiting for review' }),
    ).toBeInTheDocument();

    await user.click(row.getByRole('button', { name: 'Approve' }));

    // Wait for the save result so an optimistic UI change alone cannot pass.
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Fare approved',
    );
    await expectStatusRequest(adultFare.fare_id, 'approved');
    expect(row.getByRole('cell', { name: 'Approved' })).toBeInTheDocument();
    expect(row.getByRole('button', { name: 'Undo' })).toBeEnabled();
  });

  it('saves an undo and returns the fare to Waiting for review', async () => {
    const user = userEvent.setup();
    await renderFareChanges([{ ...adultFare, status: 'approved' }]);
    mockSavedStatus(adultFare, 'waiting', false);
    const row = fareRow(adultFare.fare_id);
    expect(row.getByRole('cell', { name: 'Approved' })).toBeInTheDocument();

    await user.click(row.getByRole('button', { name: 'Undo' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Approval undone',
    );
    await expectStatusRequest(adultFare.fare_id, 'waiting');
    expect(
      row.getByRole('cell', { name: 'Waiting for review' }),
    ).toBeInTheDocument();
    expect(row.getByRole('button', { name: 'Approve' })).toBeEnabled();
  });

  it('counts only the fare approved when multiple changes are waiting', async () => {
    const user = userEvent.setup();
    await renderFareChanges([adultFare, youthFare]);
    mockSavedStatus(adultFare, 'approved', false);
    const adultRow = fareRow(adultFare.fare_id);
    const youthRow = fareRow(youthFare.fare_id);
    expectSummary('0 approved, 0 rejected of 2 changes');

    await user.click(adultRow.getByRole('button', { name: 'Approve' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Fare approved',
    );
    await expectStatusRequest(adultFare.fare_id, 'approved');
    expect(
      adultRow.getByRole('cell', { name: 'Approved' }),
    ).toBeInTheDocument();
    expect(
      youthRow.getByRole('cell', { name: 'Waiting for review' }),
    ).toBeInTheDocument();
    expect(youthRow.getByRole('button', { name: 'Approve' })).toBeEnabled();
    expectSummary('1 approved, 0 rejected of 2 changes');
  });

  it('rolls back the optimistic approval and shows an error when saving fails', async () => {
    const user = userEvent.setup();
    await renderFareChanges([adultFare]);
    const save = Promise.withResolvers();
    fetchMock.mockReturnValueOnce(save.promise);
    const row = fareRow(adultFare.fare_id);

    await user.click(row.getByRole('button', { name: 'Approve' }));

    expect(row.getByRole('button', { name: 'Saving...' })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Publish approved changes' }),
    ).toBeDisabled();
    expect(row.getByRole('cell', { name: 'Approved' })).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await expectStatusRequest(adultFare.fare_id, 'approved');

    save.resolve(new Response(null, { status: 500 }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not save the change. Try again.',
    );
    expect(
      row.getByRole('cell', { name: 'Waiting for review' }),
    ).toBeInTheDocument();
    expect(row.getByRole('button', { name: 'Approve' })).toBeEnabled();
    expect(
      screen.getByRole('button', { name: 'Publish approved changes' }),
    ).toBeEnabled();
    expectSummary('0 approved, 0 rejected of 1 changes');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('Publish approved changes (Issue #34)', () => {
  const approvedAdultFare = { ...adultFare, status: 'approved' };
  const approvedYouthFare = { ...youthFare, status: 'approved' };
  const rejectedYouthFare = {
    ...youthFare,
    status: 'rejected',
    reason: 'Incorrect fare tier',
  };
  const publishButtonName = 'Publish approved changes';
  const noApprovedWarning = 'Approve at least one change first';
  const publishError = 'Could not publish fare changes. Try again.';

  it.each([
    [[approvedAdultFare], 1, '1 change published'],
    [[approvedAdultFare, approvedYouthFare], 2, '2 changes published'],
    // Resolved list (approved + rejected) can be published, and only approved fares update prices.
    [[approvedAdultFare, rejectedYouthFare], 1, '1 change published'],
  ])(
    'posts approved changes and shows the server count %#',
    async (changes, count, message) => {
      const user = userEvent.setup();
      await renderFareChanges(changes);
      fetchMock
        .mockResolvedValueOnce(
          Response.json({ agencyId: 'miway', published_count: count }),
        )
        .mockResolvedValueOnce(noPendingImportResponse());

      await user.click(screen.getByRole('button', { name: publishButtonName }));

      expect(
        await screen.findByText('No pending import to review.'),
      ).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent(message);
      expect(fetchMock).toHaveBeenCalledTimes(3);
      const [initial, publish, refresh] = fetchMock.mock.calls.map(
        (call) => new Request(...call),
      );
      expect(new URL(publish.url).pathname).toBe(
        '/api/admin/fare-changes/publish',
      );
      expect(publish.method).toBe('POST');
      expect(publish.body).toBeNull();
      expect(refresh.method).toBe('GET');
      expect(refresh.url).toBe(initial.url);
    },
  );

  it('warns when changes are still unresolved without making a publish request', async () => {
    const user = userEvent.setup();
    await renderFareChanges([approvedAdultFare, youthFare]);

    await user.click(screen.getByRole('button', { name: publishButtonName }));

    expect(screen.getByRole('alert').textContent).toBe(noApprovedWarning);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      'the server finds unresolved fares',
      () => Response.json({ code: 'NO_APPROVED_CHANGES' }, { status: 400 }),
      noApprovedWarning,
    ],
    [
      'an HTTP error occurs',
      () => Response.json({ code: 'FARE_PUBLISH_FAILED' }, { status: 500 }),
      publishError,
    ],
    [
      'the network request fails',
      () => Promise.reject(new TypeError('Network unavailable')),
      publishError,
    ],
  ])('shows an alert when %s', async (_case, respond, message) => {
    const user = userEvent.setup();
    await renderFareChanges([approvedAdultFare]);
    fetchMock.mockImplementationOnce(respond);

    await user.click(screen.getByRole('button', { name: publishButtonName }));

    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: publishButtonName }),
    ).toBeEnabled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['missing count', () => Response.json({ agencyId: 'miway' })],
    ['invalid count', () => Response.json({ published_count: '7' })],
    ['malformed JSON', () => new Response('{')],
  ])(
    'does not report success for a response with %s',
    async (_case, respond) => {
      const user = userEvent.setup();
      await renderFareChanges([approvedAdultFare]);
      fetchMock
        .mockImplementationOnce(respond)
        .mockResolvedValueOnce(noPendingImportResponse());

      await user.click(screen.getByRole('button', { name: publishButtonName }));

      expect(
        await screen.findByText('No pending import to review.'),
      ).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Could not confirm how many changes were published.',
      );
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    },
  );

  it('prevents repeat clicks and status changes while publishing and refreshing', async () => {
    const user = userEvent.setup();
    await renderFareChanges([approvedAdultFare, rejectedYouthFare]);
    const publish = Promise.withResolvers();
    const refresh = Promise.withResolvers();
    fetchMock
      .mockReturnValueOnce(publish.promise)
      .mockReturnValueOnce(refresh.promise);

    await user.dblClick(
      screen.getByRole('button', { name: publishButtonName }),
    );

    const publishingButton = screen.getByRole('button', {
      name: 'Publishing…',
    });
    expect(publishingButton).toBeDisabled();
    expect(screen.getAllByRole('button', { name: 'Undo' })[0]).toBeDisabled();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    publish.resolve(Response.json({ published_count: 1 }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(publishingButton).toBeDisabled();
    await user.click(publishingButton);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    refresh.resolve(fareChangesResponse([youthFare]));
    expect(
      await screen.findByRole('button', { name: publishButtonName }),
    ).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled();
    expect(
      screen.queryByRole('button', { name: 'Undo' }),
    ).not.toBeInTheDocument();
  });

  it('clears a previous success immediately when starting a new publish that fails', async () => {
    const user = userEvent.setup();
    await renderFareChanges([approvedAdultFare]);
    const nextPublish = Promise.withResolvers();
    fetchMock
      .mockResolvedValueOnce(Response.json({ published_count: 1 }))
      .mockResolvedValueOnce(fareChangesResponse([approvedYouthFare]))
      .mockReturnValueOnce(nextPublish.promise);

    await user.click(screen.getByRole('button', { name: publishButtonName }));
    expect(
      await screen.findByRole('cell', { name: youthFare.fare_id }),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('1 change published');

    await user.click(screen.getByRole('button', { name: publishButtonName }));
    expect(screen.getByRole('button', { name: 'Publishing…' })).toBeDisabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    nextPublish.resolve(new Response(null, { status: 500 }));
    expect(await screen.findByRole('alert')).toHaveTextContent(publishError);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('preserves confirmed success when the subsequent refresh fails', async () => {
    const user = userEvent.setup();
    await renderFareChanges([approvedAdultFare]);
    fetchMock
      .mockResolvedValueOnce(Response.json({ published_count: 1 }))
      .mockResolvedValueOnce(new Response(null, { status: 500 }));

    await user.click(screen.getByRole('button', { name: publishButtonName }));

    expect(
      await screen.findByText(/Could not load fare changes/),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('1 change published');
  });

  it('ignores an older initial load that finishes after the publish refresh', async () => {
    const user = userEvent.setup();
    const earlierLoad = Promise.withResolvers();
    fetchMock
      .mockReturnValueOnce(earlierLoad.promise)
      .mockResolvedValueOnce(fareChangesResponse([approvedAdultFare]))
      .mockResolvedValueOnce(Response.json({ published_count: 1 }))
      .mockResolvedValueOnce(noPendingImportResponse());

    render(
      <StrictMode>
        <ReviewUpdates />
      </StrictMode>,
    );
    await user.click(
      await screen.findByRole('button', { name: publishButtonName }),
    );
    expect(
      await screen.findByText('No pending import to review.'),
    ).toBeInTheDocument();

    await act(async () => {
      earlierLoad.resolve(fareChangesResponse([approvedAdultFare]));
    });

    expect(
      screen.getByText('No pending import to review.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('1 change published');
  });
});

describe('Reject Fare Change messages and flow (Issue #250 / #251)', () => {
  function fareRow(fareId) {
    return within(
      screen.getByRole('cell', { name: fareId, exact: true }).closest('tr'),
    );
  }

  it.each([null, '', '   ', '\t\n'])(
    'rejects blank reason (%j) with missing-reason message',
    (reason) => {
      expect(validateRejectReason(reason)).toEqual({
        valid: false,
        message: MISSING_REJECT_REASON_MESSAGE,
      });
    },
  );

  it('accepts non-empty rejection reason', () => {
    expect(validateRejectReason('Incorrect rider fare')).toEqual({
      valid: true,
      message: '',
    });
  });

  it('formats success and error feedback with matching roles', () => {
    expect(formatRejectResultMessage(true)).toEqual({
      type: 'status',
      text: 'Fare rejected',
    });
    expect(formatRejectResultMessage(false)).toEqual({
      type: 'alert',
      text: 'Could not reject the change. Try again.',
    });
  });

  it('renders alert when rejecting with a blank reason', async () => {
    const user = userEvent.setup();
    await renderFareChanges([adultFare]);
    const row = fareRow(adultFare.fare_id);

    await user.click(row.getByRole('button', { name: 'Reject' }));
    await user.click(row.getByRole('button', { name: 'Confirm reject' }));

    expect(row.getByRole('alert')).toHaveTextContent(
      MISSING_REJECT_REASON_MESSAGE,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('saves rejection with reason and clears reason when undone', async () => {
    const user = userEvent.setup();
    await renderFareChanges([adultFare, youthFare]);
    fetchMock.mockResolvedValueOnce(
      Response.json({
        fare_id: adultFare.fare_id,
        agency_id: adultFare.agency_id,
        status: 'rejected',
        reason: 'Incorrect fare amount',
        allApproved: false,
      }),
    );

    const adultRow = fareRow(adultFare.fare_id);
    await user.click(adultRow.getByRole('button', { name: 'Reject' }));
    await user.type(
      adultRow.getByLabelText('Rejection reason'),
      'Incorrect fare amount',
    );
    await user.click(adultRow.getByRole('button', { name: 'Confirm reject' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Fare rejected',
    );
    expect(adultRow.getByText('Rejected')).toBeInTheDocument();
    expect(
      adultRow.getByText('Reason: Incorrect fare amount'),
    ).toBeInTheDocument();
    expectSummary('0 approved, 1 rejected of 2 changes');

    const patchRequest = new Request(...fetchMock.mock.calls[1]);
    expect(await patchRequest.json()).toEqual({
      status: 'rejected',
      reason: 'Incorrect fare amount',
    });

    fetchMock.mockResolvedValueOnce(
      Response.json({
        fare_id: adultFare.fare_id,
        agency_id: adultFare.agency_id,
        status: 'waiting',
        allApproved: false,
      }),
    );
    await user.click(adultRow.getByRole('button', { name: 'Undo' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Approval undone',
    );
    expect(adultRow.queryByText(/Reason:/)).not.toBeInTheDocument();
    expectSummary('0 approved, 0 rejected of 2 changes');
  });
});
