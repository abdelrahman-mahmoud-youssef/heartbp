import type { Db } from '@/core/db/db';

import { recordAudit, type AuditKind } from './audit-events';

// For an event that changes nothing else, so the audit row is its own transaction.
export class AuditLog {
  constructor(
    private readonly db: Db,
    private readonly newId: () => string,
    private readonly now: () => Date,
  ) {}

  record(kind: AuditKind, refId: string | null): void {
    this.db.transaction((tx) => recordAudit(tx, { id: this.newId(), kind, refId, at: this.now() }));
  }
}
