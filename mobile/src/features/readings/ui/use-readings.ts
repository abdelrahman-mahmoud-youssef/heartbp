import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useCallback, useMemo } from 'react';

import { useData } from '@/core/data-services';

import type { bpReadings, bpTargets } from '../data/tables';
import { clinicalDefaults } from '../domain/clinical-data';
import {
  evaluateReading,
  rulesFrom,
  statusOf,
  type Finding,
  type ReadingStatus,
  type ReadingValues,
} from '../domain/evaluate-reading';
import type { ValidReading } from '../domain/reading-input';
import type { ValidTargets } from '../domain/target-input';

const rules = rulesFrom(clinicalDefaults);

export type TargetsRow = typeof bpTargets.$inferSelect;
export type EvaluatedReading = typeof bpReadings.$inferSelect & {
  findings: Finding[];
  status: ReadingStatus;
};

export function evaluate(reading: ReadingValues, targets: TargetsRow | null): Finding[] {
  return evaluateReading(reading, targets, rules);
}

export function useTargets(): TargetsRow | null {
  const { targets } = useData();
  const { data } = useLiveQuery(targets.currentQuery());
  return data[0] ?? null;
}

export function useEvaluatedReadings(): {
  readings: EvaluatedReading[];
  targets: TargetsRow | null;
} {
  const { readings } = useData();
  const targets = useTargets();
  const { data } = useLiveQuery(readings.listQuery());
  const evaluated = useMemo(
    () =>
      data.map((row) => {
        const findings = evaluate(row, targets);
        return { ...row, findings, status: statusOf(findings) };
      }),
    [data, targets],
  );
  return { readings: evaluated, targets };
}

function useAfterChange() {
  const { syncEngine } = useData();
  return useCallback(() => {
    syncEngine.refreshCounts();
    syncEngine.kick();
  }, [syncEngine]);
}

// Returns whether the new reading is in the severe range, which opens the urgent screen.
export function useRecordReading() {
  const { readings, targets } = useData();
  const afterChange = useAfterChange();
  return useCallback(
    (value: ValidReading): { id: string; severe: boolean } => {
      const current = targets.currentQuery().get() ?? null;
      const severe = evaluate(value, current).includes('severeRange');
      const id = readings.record(value, { severe });
      afterChange();
      return { id, severe };
    },
    [readings, targets, afterChange],
  );
}

export function useReading(id: string | undefined) {
  const { readings } = useData();
  return useMemo(() => (id == null ? undefined : readings.get(id)), [readings, id]);
}

export function useSetTargets() {
  const { targets } = useData();
  const afterChange = useAfterChange();
  return useCallback(
    (value: ValidTargets) => {
      targets.set(value);
      afterChange();
    },
    [targets, afterChange],
  );
}

export function useClearTargets() {
  const { targets } = useData();
  const afterChange = useAfterChange();
  return useCallback(() => {
    targets.clear();
    afterChange();
  }, [targets, afterChange]);
}

export function useAudit() {
  const { audit, syncEngine } = useData();
  return useCallback(
    (kind: 'emergency_started' | 'call_launched', refId: string | null) => {
      audit.record(kind, refId);
      syncEngine.refreshCounts();
      syncEngine.kick();
    },
    [audit, syncEngine],
  );
}
