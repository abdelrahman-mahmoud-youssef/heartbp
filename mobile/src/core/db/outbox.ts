import type { Db } from './db';
import { syncOutbox } from './sync-tables';

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export function enqueue(tx: Tx, entity: string, entityId: string, baseVersion: number): void {
  tx.insert(syncOutbox).values({ entity, entityId, baseVersion }).run();
}
