import { createMigratedDb } from '../../../../test/create-test-db';
import type { ChatMessage } from '../domain/conversation';
import { ConversationRepository } from './conversation-repository';

const message = (id: string, at: number, over: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  role: 'user',
  kind: 'text',
  text: id,
  redFlags: [],
  actions: [],
  createdAt: new Date(at),
  ...over,
});

test('messages are kept in order, a reply is updated in place, and clearing removes them all', async () => {
  const repo = new ConversationRepository(await createMigratedDb());
  repo.save(message('b', 2));
  repo.save(message('a', 1));
  repo.save(message('r', 3, { role: 'assistant', text: 'part' }));
  repo.save(
    message('r', 3, {
      role: 'assistant',
      text: 'whole',
      actions: [{ kind: 'open_screen', screen: 'breathing' }],
    }),
  );

  expect(repo.list().map((m) => [m.id, m.text])).toEqual([
    ['a', 'a'],
    ['b', 'b'],
    ['r', 'whole'],
  ]);
  expect(repo.list()[2].actions).toEqual([{ kind: 'open_screen', screen: 'breathing' }]);

  repo.clear();
  expect(repo.list()).toEqual([]);
});
