// src/lib/format.ts
// Kitchen CFO AI-v2 — Shared display formatters

export function formatAud(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "n/a";
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
    minimumFractionDigits: 2,
  }).format(value);
}

export function formatPct(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "n/a";
  return `${value.toFixed(1)}%`;
}

export function formatKg(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "n/a";
  return `${Math.abs(value).toFixed(1)} kg`;
}

/** Lightweight inline dollar formatter for narratives/insights: "$123.45" */
export function inlineAud(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "n/a";
  return `$${Math.abs(n).toFixed(2)}`;
}

/** Lightweight inline pct formatter for narratives/insights: "12.3%" */
export function inlinePct(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "n/a";
  return `${n.toFixed(1)}%`;
}

export function formatDateLabel(value: string | Date): string {
  return new Intl.DateTimeFormat("en-AU", {
    dateStyle: "medium",
  }).format(value instanceof Date ? value : new Date(value));
}
