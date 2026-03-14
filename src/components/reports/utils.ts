// src/components/reports/utils.ts
// Shared presentation utilities for report components.

/** Clamp a percentage to the range [8, 100] for progress bar display. */
export function clampPercent(value: number): number {
  return Math.max(8, Math.min(100, Math.round(value)));
}
