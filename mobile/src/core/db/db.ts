import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';

import type * as schema from './schema';

export type Db = BaseSQLiteDatabase<'sync', { changes: number }, typeof schema>;
