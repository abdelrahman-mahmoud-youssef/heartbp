export const arms = ['left', 'right'] as const;
export type Arm = (typeof arms)[number];

export const positions = ['sitting', 'standing', 'lying'] as const;
export type Position = (typeof positions)[number];

export const readingSources = ['manual', 'bluetooth', 'health_import'] as const;
export type ReadingSource = (typeof readingSources)[number];

export type Reading = {
  id: string;
  systolicMmhg: number;
  diastolicMmhg: number;
  pulseBpm: number | null;
  measuredAt: Date;
  timeZone: string;
  arm: Arm | null;
  position: Position | null;
  source: ReadingSource;
  note: string | null;
};

export type Targets = {
  id: string;
  systolicUpperMmhg: number;
  systolicLowerMmhg: number | null;
  diastolicUpperMmhg: number;
  diastolicLowerMmhg: number | null;
  pulseLowerBpm: number | null;
  pulseUpperBpm: number | null;
  setBy: 'patient' | 'doctor';
  effectiveFrom: Date;
};
