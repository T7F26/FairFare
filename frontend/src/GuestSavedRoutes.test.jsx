
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import '@testing-library/jest-dom/vitest';
import GuestSavedRoutes from './GuestSavedRoutes.jsx';

describe('Guest Saved Routes - Issue #53', () => {
  it('shows login popup when Saved Routes is clicked', () => {
    render(<GuestSavedRoutes />);

    fireEvent.click(
      screen.getByRole('button', { name: 'Saved Routes' })
    );

    expect(
      screen.getByRole('dialog')
    ).toBeInTheDocument();

    expect(
      screen.getByText('Log in to save routes')
    ).toBeInTheDocument();
  });

  it('closes popup when Close is clicked', () => {
    render(<GuestSavedRoutes />);

    fireEvent.click(
      screen.getByRole('button', { name: 'Saved Routes' })
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Close' })
    );

    expect(
      screen.queryByRole('dialog')
    ).not.toBeInTheDocument();
  });
});
