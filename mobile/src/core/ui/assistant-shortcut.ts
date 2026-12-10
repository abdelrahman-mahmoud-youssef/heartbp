import { createContext, useContext } from 'react';

// On for the patient's own screens; the shell that knows the account is linked turns it on.
export const AssistantShortcutContext = createContext(false);

export function useAssistantShortcut(): boolean {
  return useContext(AssistantShortcutContext);
}
