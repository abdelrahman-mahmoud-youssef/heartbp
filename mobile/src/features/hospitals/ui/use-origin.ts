import { useCallback, useEffect, useState } from 'react';

import {
  freshFix,
  lastKnownFix,
  locationAccess,
  requestLocationAccess,
  type LocationAccess,
} from '@/core/location';

import type { Point } from '../domain/hospitals';

const FRESH_FIX_TIMEOUT_MS = 10_000;

export type Origin = {
  access: LocationAccess | 'checking';
  point: Point | null;
  allow: () => Promise<void>;
};

// The last known position sorts the list at once; a fresh fix replaces it when it arrives.
export function useOrigin(): Origin {
  const [access, setAccess] = useState<Origin['access']>('checking');
  const [point, setPoint] = useState<Point | null>(null);

  const locate = useCallback(async (isActive: () => boolean) => {
    const last = await lastKnownFix();
    if (last != null && isActive()) setPoint(last);
    const fresh = await freshFix(FRESH_FIX_TIMEOUT_MS);
    if (fresh != null && isActive()) setPoint(fresh);
  }, []);

  useEffect(() => {
    let active = true;
    void locationAccess().then((current) => {
      if (!active) return;
      setAccess(current);
      if (current === 'granted') void locate(() => active);
    });
    return () => {
      active = false;
    };
  }, [locate]);

  const allow = useCallback(async () => {
    const current = await requestLocationAccess();
    setAccess(current);
    if (current === 'granted') await locate(() => true);
  }, [locate]);

  return { access, point, allow };
}
