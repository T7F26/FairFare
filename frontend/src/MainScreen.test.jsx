import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import MainScreen from './MainScreen.jsx';
import App from './App.jsx';

describe('Main Screen - Continue as Guest (#50)', () => {
  it('shows the welcome heading and a "Continue as guest" button', () => {
    render(<MainScreen onContinueAsGuest={() => {}} />);

    expect(
      screen.getByRole('heading', { name: 'Welcome to FairFare' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Continue as guest' }),
    ).toBeInTheDocument();
  });

  it('calls onContinueAsGuest when the button is clicked', () => {
    const onContinueAsGuest = vi.fn();
    render(<MainScreen onContinueAsGuest={onContinueAsGuest} />);

    fireEvent.click(screen.getByRole('button', { name: 'Continue as guest' }));

    expect(onContinueAsGuest).toHaveBeenCalledTimes(1);
  });

  it('opens Find your trip from the Main Screen in the app', () => {
    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'Welcome to FairFare' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Continue as guest' }));

    expect(
      screen.getByRole('heading', { name: 'Find your trip' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Welcome to FairFare' }),
    ).not.toBeInTheDocument();
  });
});
