// The message shown after Delete on a saved route.
export function getDeleteRouteMessage(result, remainingRoutes) {
  if (result === 'cancel') {
    return '';
  }

  if (result === 'error') {
    return 'Route could not be deleted. Try again later.';
  }

  if (result === 'success') {
    return remainingRoutes === 0 ? 'You have no saved routes' : 'Route deleted';
  }

  return '';
}
