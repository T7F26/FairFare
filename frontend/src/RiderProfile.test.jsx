import { render, screen, waitFor, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import App from './App.jsx';
import RiderProfile from './RiderProfile.jsx';
import TripSearch from './TripSearch.jsx';

// Unit tests for Select Rider Category: choosing and saving a category on the Rider Profile screen.

const CATEGORIES = [
  { category_id: 1, category_name: 'Adult' },
  { category_id: 2, category_name: 'Youth' },
  { category_id: 3, category_name: 'Student' },
  { category_id: 4, category_name: 'Post-Secondary Student' },
  { category_id: 5, category_name: 'Senior' },
  { category_id: 6, category_name: 'Low-Income' },
];

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url) => {
    if (url.includes('/api/rider-categories')) return Response.json(CATEGORIES);
    if (url.includes('geocoding') || url.includes('searchbox')) return Response.json({ features: [] });
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetchMock);
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
});

describe('Rider Profile', () => {
  it('lists all six rider categories', async () => {
    render(<RiderProfile />);

    await waitFor(() => expect(screen.getByRole('option', { name: 'Low-Income' })).toBeInTheDocument());
    const names = within(screen.getByLabelText('Rider category'))
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(names).toEqual([
      'Choose a category', 'Adult', 'Youth', 'Student', 'Post-Secondary Student', 'Senior', 'Low-Income',
    ]);
  });

  it('shows "Choose a rider category" when saving without a category', async () => {
    const user = userEvent.setup();
    render(<RiderProfile />);

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Choose a rider category');
    expect(localStorage.getItem('fairfare.riderCategoryId')).toBeNull();
  });

  it('saves Senior and shows it as the rider category in the profile', async () => {
    const user = userEvent.setup();
    render(<RiderProfile />);

    await waitFor(() => expect(screen.getByRole('option', { name: 'Senior' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText('Rider category'), 'Senior');
    await user.selectOptions(screen.getByLabelText('Payment method'), 'PRESTO tap');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByRole('status')).toHaveTextContent('Rider category saved');
    expect(screen.getByText('Senior', { selector: 'strong' })).toBeInTheDocument();
    expect(localStorage.getItem('fairfare.riderCategoryId')).toBe('5');
  });

  it('keeps the saved category after the profile is opened again', async () => {
    localStorage.setItem('fairfare.riderCategoryId', '5');
    render(<RiderProfile />);

    await waitFor(() => expect(screen.getByText('Senior', { selector: 'strong' })).toBeInTheDocument());
    expect(screen.getByLabelText('Rider category')).toHaveDisplayValue('Senior');
  });

  it('starts Find your trip with the saved category for a rider who is not a guest', async () => {
    localStorage.setItem('fairfare.riderCategoryId', '5');
    render(<TripSearch />);

    await waitFor(() => expect(screen.getByLabelText(/Rider category/i)).toHaveDisplayValue('Senior'));
  });

  it('ignores the saved category for a guest', async () => {
    localStorage.setItem('fairfare.riderCategoryId', '5');
    render(<TripSearch isGuest />);

    await waitFor(() => expect(screen.getByRole('option', { name: 'Senior' })).toBeInTheDocument());
    expect(screen.getByLabelText(/Rider category/i)).toHaveDisplayValue('Adult');
  });

  it('opens the Rider Profile from the Main Screen', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Rider Profile' }));

    expect(screen.getByRole('heading', { name: 'Rider Profile' })).toBeInTheDocument();
  });
});

describe('Rider Profile - Select Payment Method', () => {
  async function chooseSenior(user) {
    await waitFor(() => expect(screen.getByRole('option', { name: 'Senior' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText('Rider category'), 'Senior');
  }

  it('lists PRESTO tap, debit/credit tap and cash', () => {
    render(<RiderProfile />);

    const names = within(screen.getByLabelText('Payment method'))
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(names).toEqual(['Select a payment method', 'PRESTO tap', 'Debit/credit tap', 'Cash']);
  });

  it('shows "Choose a payment method" when saving without a payment method', async () => {
    const user = userEvent.setup();
    render(<RiderProfile />);

    await chooseSenior(user);
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Choose a payment method');
    expect(screen.getByLabelText('Payment method')).toHaveAttribute('aria-invalid', 'true');
    expect(localStorage.getItem('fairfare.paymentMethod')).toBeNull();
    expect(localStorage.getItem('fairfare.riderCategoryId')).toBeNull();
  });

  it('clears the message once a payment method is chosen', async () => {
    const user = userEvent.setup();
    render(<RiderProfile />);

    await chooseSenior(user);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a payment method');

    await user.selectOptions(screen.getByLabelText('Payment method'), 'Cash');

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('saves Cash and keeps it after the profile is opened again', async () => {
    const user = userEvent.setup();
    render(<RiderProfile />);

    await chooseSenior(user);
    await user.selectOptions(screen.getByLabelText('Payment method'), 'Cash');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByRole('status')).toHaveTextContent('Rider category saved');
    expect(screen.getByText('Cash', { selector: 'strong' })).toBeInTheDocument();
    expect(localStorage.getItem('fairfare.paymentMethod')).toBe('cash');

    cleanup();
    render(<RiderProfile />);
    expect(screen.getByLabelText('Payment method')).toHaveDisplayValue('Cash');
  });
});
