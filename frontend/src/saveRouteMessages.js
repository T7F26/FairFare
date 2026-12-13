// The message shown after Save route.
export function getSaveRouteMessage(status, isLoggedIn = true) {
  if (!isLoggedIn || status === 401) {
    return 'Log in to save routes';
  }

  if (status === 201) {
    return 'Route saved';
  }

  if (status === 409) {
    return 'This route is already saved';
  }

  return 'Unable to save route. Please try again';
}

// The message shown after a log in or sign up attempt.
export function getAuthMessage(status, email, password, action = 'login') {
  if (!email?.trim() || !password?.trim()) {
    return 'Enter your email and password';
  }

  if (status === 409 && action === 'signup') {
    return 'This email is already registered';
  }

  if (status === 401 && action === 'login') {
    return 'Wrong email or password';
  }

  return '';
}
