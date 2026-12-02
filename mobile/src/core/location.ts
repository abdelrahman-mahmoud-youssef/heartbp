import * as Location from 'expo-location';

export type Fix = { latitude: number; longitude: number; at: Date };

export type LocationAccess = 'granted' | 'askable' | 'blocked';

function accessOf(p: { granted: boolean; canAskAgain: boolean }): LocationAccess {
  if (p.granted) return 'granted';
  return p.canAskAgain ? 'askable' : 'blocked';
}

export async function locationAccess(): Promise<LocationAccess> {
  return accessOf(await Location.getForegroundPermissionsAsync());
}

// Only after a screen's own explanation, never on the emergency screen: a system dialog must never cover the call button.
export async function requestLocationAccess(): Promise<LocationAccess> {
  return accessOf(await Location.requestForegroundPermissionsAsync());
}

const toFix = (p: Location.LocationObject): Fix => ({
  latitude: p.coords.latitude,
  longitude: p.coords.longitude,
  at: new Date(p.timestamp),
});

export async function lastKnownFix(): Promise<Fix | null> {
  const position = await Location.getLastKnownPositionAsync().catch(() => null);
  return position == null ? null : toFix(position);
}

export async function freshFix(timeoutMs: number): Promise<Fix | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });
  const fix = Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).then(
    toFix,
    () => null,
  );
  try {
    return await Promise.race([fix, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
