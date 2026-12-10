import data from '../../../../assets/clinical/default_categories.json';

// Every clinical number comes from this data file (heartbp-clinical-safety §1, §3), all pending review.
export type Category = {
  name: string;
  systolic_above_mmhg?: number;
  diastolic_above_mmhg?: number;
  systolic_at_least_mmhg?: number;
  diastolic_at_least_mmhg?: number;
};

export type ClinicalDefaults = {
  categories: readonly Category[];
  severe: { systolicAboveMmhg: number; diastolicAboveMmhg: number; recheckWaitSeconds: number };
  redFlags: readonly string[];
  reject: {
    pressureMinMmhg: number;
    pressureMaxMmhg: number;
    pulseMinBpm: number;
    pulseMaxBpm: number;
  };
  confirm: {
    pressureMinMmhg: number;
    pressureMaxMmhg: number;
    pulseMinBpm: number;
    pulseMaxBpm: number;
  };
  trend: { windowDays: number; minReadings: number; categoriesWithoutTargets: readonly string[] };
  breathing: { inhaleSeconds: number; exhaleSeconds: number; sessionMinutes: readonly number[] };
  insights: {
    windowDays: number;
    minSpanDays: number;
    minReadingsPerGroup: number;
    minDifferenceMmhg: number;
    morningHours: readonly [number, number];
    eveningHours: readonly [number, number];
    weekendDays: readonly number[];
  };
  doses: { missedAfterMinutes: number };
};

const limits = (tier: typeof data.plausibility.reject) => ({
  pressureMinMmhg: tier.pressure_min_mmhg,
  pressureMaxMmhg: tier.pressure_max_mmhg,
  pulseMinBpm: tier.pulse_min_bpm,
  pulseMaxBpm: tier.pulse_max_bpm,
});

export const clinicalDefaults: ClinicalDefaults = {
  categories: data.categories.rows,
  severe: {
    systolicAboveMmhg: data.severe_range.systolic_above_mmhg,
    diastolicAboveMmhg: data.severe_range.diastolic_above_mmhg,
    recheckWaitSeconds: data.severe_range.recheck_wait_seconds,
  },
  redFlags: data.red_flags.map((flag) => flag.id),
  reject: limits(data.plausibility.reject),
  confirm: limits(data.plausibility.confirm),
  trend: {
    windowDays: data.trend.window_days,
    minReadings: data.trend.min_readings,
    categoriesWithoutTargets: data.trend.categories_without_targets,
  },
  breathing: {
    inhaleSeconds: data.breathing.inhale_seconds,
    exhaleSeconds: data.breathing.exhale_seconds,
    sessionMinutes: data.breathing.session_minutes,
  },
  insights: {
    windowDays: data.insights.window_days,
    minSpanDays: data.insights.min_span_days,
    minReadingsPerGroup: data.insights.min_readings_per_group,
    minDifferenceMmhg: data.insights.min_difference_mmhg,
    morningHours: [data.insights.morning_hours[0], data.insights.morning_hours[1]],
    eveningHours: [data.insights.evening_hours[0], data.insights.evening_hours[1]],
    weekendDays: data.insights.weekend_days,
  },
  doses: { missedAfterMinutes: data.doses.missed_after_minutes },
};
