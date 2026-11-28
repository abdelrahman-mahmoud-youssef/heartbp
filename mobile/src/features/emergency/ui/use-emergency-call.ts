import { useCallback, useState } from 'react';
import { Linking } from 'react-native';

import { readEmergencyNumber, type EmergencyNumber } from '../data/emergency-number';
import { dialUrl } from '../domain/emergency-numbers';

// The dialer opens with the number filled in, or empty when none is known (heartbp-clinical-safety §9).
export function useEmergencyCall(beforeCall?: () => void): {
  emergency: EmergencyNumber;
  call: () => void;
} {
  const [emergency] = useState(() => readEmergencyNumber());
  const call = useCallback(() => {
    try {
      beforeCall?.();
    } catch {
      // The call matters more than its audit row.
    }
    void Linking.openURL(dialUrl(emergency.number)).catch(() => undefined);
  }, [beforeCall, emergency.number]);
  return { emergency, call };
}
