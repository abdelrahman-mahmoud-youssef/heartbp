import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { StatusMessage } from '@/core/ui/status-message';
import { useServices } from '@/core/providers';

import migrations from '../../../drizzle/migrations';
import type { AppDatabase } from './open-database';

export function MigrationGate({ children }: { children: ReactNode }) {
  const { database, retryDatabase, acknowledgeDatabaseReset } = useServices();
  const { t } = useTranslation();

  if (database.status === 'opening') {
    return <StatusMessage title={t('database.opening')} />;
  }
  if (database.status === 'failed') {
    return (
      <StatusMessage
        title={t('database.failed')}
        hint={t('database.failedHint')}
        actionLabel={t('common.retry')}
        onAction={retryDatabase}
      />
    );
  }
  if (database.reset) {
    return (
      <StatusMessage
        title={t('database.resetTitle')}
        hint={t('database.resetHint')}
        actionLabel={t('common.continue')}
        onAction={acknowledgeDatabaseReset}
      />
    );
  }
  return (
    <Migrated db={database.db} onRetry={retryDatabase}>
      {children}
    </Migrated>
  );
}

function Migrated({
  db,
  onRetry,
  children,
}: {
  db: AppDatabase;
  onRetry: () => void;
  children: ReactNode;
}) {
  const { success, error } = useMigrations(db, migrations);
  const { t } = useTranslation();

  if (error != null) {
    return (
      <StatusMessage
        title={t('database.failed')}
        hint={t('database.failedHint')}
        actionLabel={t('common.retry')}
        onAction={onRetry}
      />
    );
  }
  if (!success) {
    return <StatusMessage title={t('database.opening')} />;
  }
  return children;
}
