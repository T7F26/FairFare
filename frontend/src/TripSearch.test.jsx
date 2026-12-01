import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import TripSearch from './TripSearch';

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => Response.json({ features: [] }));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
});

describe('Enter Destination (#62)', () => {
  it('sets Union Station as the destination and runs the search', async () => {
    fetchMock
      .mockResolvedValueOnce(
        Response.json({
          features: [{ id: '1', place_name: 'Union Station', center: [-79.38, 43.65] }],
        })
      )
      .mockResolvedValueOnce(Response.json([]));

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const user = userEvent.setup();
    render(<TripSearch />);

    await user.type(screen.getByLabelText('To'), 'Union');
    const suggestion = await screen.findByText(/Union Station/i);
    await user.click(suggestion);

    expect(screen.getByLabelText('To')).toHaveValue('Union Station');

    await user.click(screen.getByRole('button', { name: /Search/i }));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Searching../i })).toBeDisabled();
    expect(logSpy).toHaveBeenCalledWith(
      'Searching trip from',
      null,
      'to',
      expect.objectContaining({ name: 'Union Station' })
    );

    logSpy.mockRestore();
  });

  it('rejects selecting the same place as the starting point', async () => {
    fetchMock
      .mockResolvedValueOnce(
        Response.json({
          features: [{ id: '1', place_name: 'Union Station', center: [-79.38, 43.65] }],
        })
      )
      .mockResolvedValueOnce(Response.json([]));

    const user = userEvent.setup();
    render(<TripSearch />);

    await user.type(screen.getByLabelText('From'), 'Union');
    const fromSuggestion = await screen.findByText(/Union Station/i);
    await user.click(fromSuggestion);

    fetchMock
      .mockResolvedValueOnce(
        Response.json({
          features: [{ id: '1', place_name: 'Union Station', center: [-79.38, 43.65] }],
        })
      )
      .mockResolvedValueOnce(Response.json([]));

    await user.type(screen.getByLabelText('To'), 'Union');
    const toSuggestion = await screen.findByText(/Union Station/i);
    await user.click(toSuggestion);

    await user.click(screen.getByRole('button', { name: /Search/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        /Start and destination can't be the same/i
      );
    });
    expect(screen.getByRole('button', { name: /^Search$/i })).toBeEnabled();
  });

  it('stops the search and shows an error when destination is empty', async () => {
    const user = userEvent.setup();
    render(<TripSearch />);

    await user.click(screen.getByRole('button', { name: /Search/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Enter a destination/i);
    });
    expect(screen.getByRole('button', { name: /^Search$/i })).toBeEnabled();
  });
});