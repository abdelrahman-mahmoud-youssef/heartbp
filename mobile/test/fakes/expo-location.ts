type Coords = { latitude: number; longitude: number };
type Position = { coords: Coords; timestamp: number };

export const fakeLocation = {
  permission: { granted: false, status: 'undetermined', canAskAgain: true },
  grantOnRequest: true,
  lastKnown: null as Position | null,
  current: null as Promise<Position> | null,
  requests: 0,
  reset() {
    this.permission = { granted: false, status: 'undetermined', canAskAgain: true };
    this.grantOnRequest = true;
    this.lastKnown = null;
    this.current = null;
    this.requests = 0;
  },
};

export const Accuracy = { High: 4 };

export async function getForegroundPermissionsAsync() {
  return fakeLocation.permission;
}

export async function requestForegroundPermissionsAsync() {
  fakeLocation.requests += 1;
  fakeLocation.permission = fakeLocation.grantOnRequest
    ? { granted: true, status: 'granted', canAskAgain: true }
    : { granted: false, status: 'denied', canAskAgain: false };
  return fakeLocation.permission;
}

export async function getLastKnownPositionAsync() {
  return fakeLocation.lastKnown;
}

export function getCurrentPositionAsync(): Promise<Position> {
  return fakeLocation.current ?? new Promise<Position>(() => undefined);
}
