import { describe, it, expect } from 'vitest';
import {
  getSaveRouteMessage,
  getAuthMessage
} from './saveRouteMessages.js';

describe('Success/error messages - Issue #307', () => {
  it('shows Route saved for status 201', () => {
    expect(getSaveRouteMessage(201)).toBe('Route saved');
  });

  it('shows already saved for status 409', () => {
    expect(getSaveRouteMessage(409))
      .toBe('This route is already saved');
  });

  it('asks guests to log in', () => {
    expect(getSaveRouteMessage(null, false))
      .toBe('Log in to save routes');
  });

  it('asks unauthenticated users to log in', () => {
    expect(getSaveRouteMessage(401))
      .toBe('Log in to save routes');
  });

  it('shows wrong email or password', () => {
    expect(getAuthMessage(401, 'test@email.com', 'wrong', 'login'))
      .toBe('Wrong email or password');
  });

  it('shows email already registered', () => {
    expect(getAuthMessage(409, 'test@email.com', 'password', 'signup'))
      .toBe('This email is already registered');
  });

  it('requires email and password', () => {
    expect(getAuthMessage(null, '', '', 'login'))
      .toBe('Enter your email and password');
  });
});
