export type BreathPhase = 'in' | 'out';

export type Pattern = { inhaleSeconds: number; exhaleSeconds: number };

export type BreathMoment = { phase: BreathPhase; secondsLeft: number };

export function breathAt(elapsedMs: number, pattern: Pattern): BreathMoment {
  const cycleMs = (pattern.inhaleSeconds + pattern.exhaleSeconds) * 1000;
  const inCycle = elapsedMs % cycleMs;
  const inhaleMs = pattern.inhaleSeconds * 1000;
  return inCycle < inhaleMs
    ? { phase: 'in', secondsLeft: Math.ceil((inhaleMs - inCycle) / 1000) }
    : { phase: 'out', secondsLeft: Math.ceil((cycleMs - inCycle) / 1000) };
}

export function breathsPerMinute(pattern: Pattern): number {
  return 60 / (pattern.inhaleSeconds + pattern.exhaleSeconds);
}
