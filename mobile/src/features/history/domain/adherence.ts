import type { DoseStatus } from '@/features/medications/domain/medication';

export type Adherence = { taken: number; skipped: number; missed: number };

// A pending dose has not happened yet, so it is not counted either way.
export function adherence(doses: readonly { status: DoseStatus }[]): Adherence {
  const count = (status: DoseStatus) => doses.filter((d) => d.status === status).length;
  return { taken: count('taken'), skipped: count('skipped'), missed: count('missed') };
}
