import { usePathname } from 'expo-router';

import { AssistantButton } from './assistant-button';

// The chat pins its own call-123 button at the top instead (decided 2026-12-10 by the product owner).
export function AssistantOrEmergency() {
  return usePathname() === '/assistant' ? null : <AssistantButton />;
}
