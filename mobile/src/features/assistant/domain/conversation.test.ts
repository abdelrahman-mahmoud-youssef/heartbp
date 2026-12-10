import {
  applyEvent,
  decodeEvent,
  historyOf,
  MAX_HISTORY_TURNS,
  type ChatMessage,
} from './conversation';

const reply = (over: Partial<ChatMessage> = {}): ChatMessage => ({
  id: 'r',
  role: 'assistant',
  kind: 'text',
  text: '',
  redFlags: [],
  actions: [],
  createdAt: new Date(0),
  ...over,
});

test('events decode, and unknown or malformed ones are dropped', () => {
  expect(decodeEvent({ type: 'text', text: 'أهلا' })).toEqual({ type: 'text', text: 'أهلا' });
  expect(decodeEvent({ type: 'emergency', red_flags: ['chest_pain', 3] })).toEqual({
    type: 'emergency',
    redFlags: ['chest_pain'],
  });
  expect(
    decodeEvent({
      type: 'action',
      action: { kind: 'propose_reading', systolic_mmhg: 128, diastolic_mmhg: 82 },
    }),
  ).toEqual({
    type: 'action',
    action: { kind: 'propose_reading', systolicMmhg: 128, diastolicMmhg: 82, pulseBpm: null },
  });
  expect(
    decodeEvent({ type: 'action', action: { kind: 'open_screen', screen: 'settings' } }),
  ).toBeNull();
  expect(
    decodeEvent({ type: 'action', action: { kind: 'propose_reading', systolic_mmhg: 12.5 } }),
  ).toBeNull();
  expect(decodeEvent({ type: 'surprise' })).toBeNull();
  expect(decodeEvent('text')).toBeNull();
});

test('text accumulates, and a deferral replaces everything said', () => {
  let r = reply();
  r = applyEvent(r, { type: 'text', text: 'ضغطك ' });
  r = applyEvent(r, { type: 'text', text: 'كويس.' });
  expect(r.text).toBe('ضغطك كويس.');
  r = applyEvent(r, { type: 'deferral' });
  expect(r).toMatchObject({ kind: 'deferral', text: '' });
  expect(applyEvent(r, { type: 'text', text: 'more' }).text).toBe('');
});

test('an emergency replaces the reply and keeps the red flags', () => {
  expect(
    applyEvent(reply({ text: 'x' }), { type: 'emergency', redFlags: ['fainting'] }),
  ).toMatchObject({
    kind: 'emergency',
    text: '',
    redFlags: ['fainting'],
  });
});

test('an error marks only an empty reply as failed', () => {
  expect(applyEvent(reply(), { type: 'error', code: 'assistant_failed' }).kind).toBe('error');
  expect(applyEvent(reply({ text: 'part' }), { type: 'error', code: 'x' }).kind).toBe('text');
});

test('history keeps only plain text turns, and only the last ones', () => {
  const messages: ChatMessage[] = [
    reply({ role: 'user', text: 'عندي وجع في صدري' }),
    reply({ kind: 'emergency' }),
    reply({ kind: 'deferral' }),
    ...Array.from({ length: 20 }, (_, i) =>
      reply({ role: i % 2 ? 'assistant' : 'user', text: `m${i}` }),
    ),
  ];
  const history = historyOf(messages);
  expect(history).toHaveLength(MAX_HISTORY_TURNS);
  expect(history.at(-1)).toEqual({ role: 'assistant', text: 'm19' });
});
