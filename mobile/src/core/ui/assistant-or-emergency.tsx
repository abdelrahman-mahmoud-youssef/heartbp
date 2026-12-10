import { usePathname } from 'expo-router';

import { AssistantButton } from './assistant-button';
import { EmergencyBar } from './emergency-bar';

// On the chat screen itself the emergency button stays, so the call to 123 is one tap away there.
export function AssistantOrEmergency() {
  return usePathname() === '/assistant' ? <EmergencyBar /> : <AssistantButton />;
}
