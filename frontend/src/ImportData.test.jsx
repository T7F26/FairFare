import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ImportData from './ImportData';
import '@testing-library/jest-dom';

// Import Data also loads the last-updated dates (#258), so the fake server answers that
// request separately and gives every other request the upload response set by mockUpload.
let uploadResponse;
const mockUpload = (response) => {
  uploadResponse = response;
};

describe('ImportData Component', () => {
  beforeEach(() => {
    uploadResponse = undefined;
    globalThis.fetch = vi.fn((url) =>
      String(url).includes('/api/admin/agencies')
        ? Promise.resolve(Response.json([]))
        : Promise.resolve(uploadResponse),
    );
  });
  it('renders the form correctly', () => {
    render(<ImportData />);
    expect(screen.getByText('Import Agency Data')).toBeInTheDocument();
    expect(screen.getByLabelText(/Agency/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/GTFS file/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Upload/i })).toBeInTheDocument();
  });
  it('shows an error if submitted without a file or agency', async () => {
    render(<ImportData />);
    const button = screen.getByRole('button', { name: /Upload/i });
    await userEvent.click(button);
    expect(screen.getByText(/✖ Choose an agency/i)).toBeInTheDocument();
  });
  it('shows a success message and record count on valid upload', async () => {
    mockUpload({
      ok: true,
      json: async () => ({
        valid: true,
        fareSnapshotComplete: true,
        recordCounts: { 'stops.txt': 10, 'routes.txt': 5 },
      }),
    });
    render(<ImportData />);
    await userEvent.selectOptions(screen.getByLabelText(/Agency/i), 'TTC');
    const file = new File(['zipcontent'], 'feed.zip', {
      type: 'application/zip',
    });
    await userEvent.upload(screen.getByLabelText(/GTFS file/i), file);
    await userEvent.click(screen.getByRole('button', { name: /Upload/i }));
    await waitFor(() => {
      expect(screen.getByText(/15 records imported/i)).toBeInTheDocument();
    });
    expect(
      screen.queryByText(
        'This file has no fare data, so fares were not changed.',
      ),
    ).not.toBeInTheDocument();
  });
  it('confirms schedule staging and warns when the upload has no usable fares', async () => {
    mockUpload(
      Response.json({
        recordsImported: 15,
        status: 'pending_review',
        fareSnapshotComplete: false,
      }),
    );
    render(<ImportData />);
    await userEvent.selectOptions(screen.getByLabelText(/Agency/i), 'TTC');
    const file = new File(['zipcontent'], 'feed.zip', {
      type: 'application/zip',
    });
    await userEvent.upload(screen.getByLabelText(/GTFS file/i), file);
    await userEvent.click(screen.getByRole('button', { name: /Upload/i }));

    expect(
      await screen.findByText(
        'This file has no fare data, so fares were not changed.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /15 schedule records staged\. Open Review Updates to publish them\./,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/changes are waiting in Review Updates/),
    ).not.toBeInTheDocument();
  });
  it('shows the specific error message if the API rejects the file', async () => {
    mockUpload({
      ok: false,
      json: async () => ({ code: 'AGENCY_MISMATCH' }),
    });
    render(<ImportData />);
    await userEvent.selectOptions(screen.getByLabelText(/Agency/i), 'TTC');
    const file = new File(['zipcontent'], 'feed.zip', {
      type: 'application/zip',
    });
    await userEvent.upload(screen.getByLabelText(/GTFS file/i), file);
    await userEvent.click(screen.getByRole('button', { name: /Upload/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/This file does not match the chosen agency/i),
      ).toBeInTheDocument();
    });
  });
});
