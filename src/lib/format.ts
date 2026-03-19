// src/lib/format.ts
// Kitchen CFO AI-v2 — Shared display formatters

export function formatAud(value: number): string {
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
    minimumFractionDigits: 2,
  }).format(value);
}

export function formatPct(value: number): string {
  return `${value.toFixed(1)}%`;
}

export function formatKg(value: number): string {
  return `${Math.abs(value).toFixed(1)} kg`;
}

export function formatDateLabel(value: string | Date): string {
  return new Intl.DateTimeFormat("en-AU", {
    dateStyle: "medium",
  }).format(value instanceof Date ? value : new Date(value));
}
