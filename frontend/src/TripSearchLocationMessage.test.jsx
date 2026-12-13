import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';

// The "Use my location" message shows under the From field on Trip Search (#223).
const locationState = vi.hoisted(() => ({ message: '' }));
vi.mock('./useLocationMessage.js', () => ({
  default: () => ({
    message: locationState.message,
    showError: () => {},
    showOutsideGTA: () => {},
    showNotFound: () => {},
    clear: () => {},
  }),
}));

import TripSearch from './TripSearch.jsx';

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json([])),
  );
});

describe('Trip Search location message (#223)', () => {
  it('shows the message right under the From field', () => {
    locationState.message = 'Location access is off - type your starting point';
    render(<TripSearch />);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(
      'Location access is off - type your starting point',
    );

    const from = screen.getByLabelText('From');
    const to = screen.getByLabelText('To');
    // The message comes after From and before To on the page.
    expect(
      from.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      alert.compareDocumentPosition(to) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('shows nothing when there is no location message', () => {
    locationState.message = '';
    render(<TripSearch />);

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
