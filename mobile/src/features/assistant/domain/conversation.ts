export const screens = ['emergency', 'hospitals', 'report', 'medications', 'breathing'] as const;
export type AssistantScreen = (typeof screens)[number];

export type AssistantAction =
  | {
      kind: 'propose_reading';
      systolicMmhg: number;
      diastolicMmhg: number;
      pulseBpm: number | null;
    }
  | { kind: 'open_screen'; screen: AssistantScreen };

export type AssistantEvent =
  | { type: 'text'; text: string }
  | { type: 'deferral' }
  | { type: 'emergency'; redFlags: string[] }
  | { type: 'action'; action: AssistantAction }
  | { type: 'error'; code: string }
  | { type: 'done' };

export type MessageKind = 'text' | 'deferral' | 'emergency' | 'error';

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  kind: MessageKind;
  text: string;
  redFlags: string[];
  actions: AssistantAction[];
  createdAt: Date;
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

function decodeAction(v: unknown): AssistantAction | null {
  if (!isRecord(v)) return null;
  if (v.kind === 'propose_reading' && whole(v.systolic_mmhg) && whole(v.diastolic_mmhg)) {
    return {
      kind: 'propose_reading',
      systolicMmhg: v.systolic_mmhg,
      diastolicMmhg: v.diastolic_mmhg,
      pulseBpm: whole(v.pulse_bpm) ? v.pulse_bpm : null,
    };
  }
  if (v.kind === 'open_screen' && screens.includes(v.screen as AssistantScreen)) {
    return { kind: 'open_screen', screen: v.screen as AssistantScreen };
  }
  return null;
}

// Unknown events are dropped, so a newer server never breaks an older app.
export function decodeEvent(v: unknown): AssistantEvent | null {
  if (!isRecord(v)) return null;
  switch (v.type) {
    case 'text':
      return typeof v.text === 'string' ? { type: 'text', text: v.text } : null;
    case 'deferral':
    case 'done':
      return { type: v.type };
    case 'emergency':
      return {
        type: 'emergency',
        redFlags: Array.isArray(v.red_flags)
          ? v.red_flags.filter((f) => typeof f === 'string')
          : [],
      };
    case 'action': {
      const action = decodeAction(v.action);
      return action == null ? null : { type: 'action', action };
    }
    case 'error':
      return { type: 'error', code: typeof v.code === 'string' ? v.code : 'unknown' };
  }
  return null;
}

// Applies one event to the reply being built. A deferral replaces the whole reply, never adds to it.
export function applyEvent(reply: ChatMessage, event: AssistantEvent): ChatMessage {
  switch (event.type) {
    case 'text':
      return reply.kind === 'text' ? { ...reply, text: reply.text + event.text } : reply;
    case 'deferral':
      return { ...reply, kind: 'deferral', text: '' };
    case 'emergency':
      return { ...reply, kind: 'emergency', text: '', redFlags: event.redFlags };
    case 'action':
      return { ...reply, actions: [...reply.actions, event.action] };
    case 'error':
      return reply.text === '' && reply.kind === 'text' ? { ...reply, kind: 'error' } : reply;
    case 'done':
      return reply;
  }
}

export const MAX_HISTORY_TURNS = 12;

// What the server may see of the past: the patient's words and the assistant's plain answers only.
export function historyOf(
  messages: readonly ChatMessage[],
): { role: 'user' | 'assistant'; text: string }[] {
  return messages
    .filter((m) => m.kind === 'text' && m.text.trim() !== '')
    .slice(-MAX_HISTORY_TURNS)
    .map((m) => ({ role: m.role, text: m.text }));
}
