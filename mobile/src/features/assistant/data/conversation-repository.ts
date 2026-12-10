import { asc } from 'drizzle-orm';

import type { Db } from '@/core/db/db';

import type { AssistantAction, ChatMessage } from '../domain/conversation';
import { assistantMessages } from './tables';

const toMessage = (row: typeof assistantMessages.$inferSelect): ChatMessage => ({
  ...row,
  actions: row.actions as AssistantAction[],
});

// The chat lives only in this device's encrypted database (in memory on the web) and is never synced.
export class ConversationRepository {
  constructor(private readonly db: Db) {}

  listQuery() {
    return this.db.select().from(assistantMessages).orderBy(asc(assistantMessages.createdAt));
  }

  list(): ChatMessage[] {
    return this.listQuery().all().map(toMessage);
  }

  save(message: ChatMessage): void {
    const row = { ...message, actions: message.actions as unknown[] };
    this.db
      .insert(assistantMessages)
      .values(row)
      .onConflictDoUpdate({ target: assistantMessages.id, set: row })
      .run();
  }

  clear(): void {
    this.db.delete(assistantMessages).run();
  }
}
