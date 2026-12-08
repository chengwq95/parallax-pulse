export const MIN_OBSERVATION_MS = Date.UTC(1800, 0, 1);
export const MAX_OBSERVATION_MS = Date.UTC(2251, 0, 1) - 1;

export function clampObservationTime(timeMs: number): number {
  return Math.min(MAX_OBSERVATION_MS, Math.max(MIN_OBSERVATION_MS, timeMs));
}

export function advanceObservationClock(timeMs: number, deltaMs: number) {
  const nextMs = clampObservationTime(timeMs + deltaMs);
  const reachedEnd = (deltaMs < 0 && nextMs === MIN_OBSERVATION_MS)
    || (deltaMs > 0 && nextMs === MAX_OBSERVATION_MS);
  return { timeMs: nextMs, reachedEnd };
}
