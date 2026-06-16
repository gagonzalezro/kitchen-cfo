// src/domain/prep/suggestPrepQuantity.ts
// Kitchen CFO AI-v2 — Prep Quantity Suggestion
// Pure deterministic. No I/O. No LLM.
//
// Learns purely from chef end-of-day feedback (no POS data):
//   JUST_RIGHT          → ideal = prepared
//   LEFTOVER  (+qty)    → ideal = prepared − leftover (floored at 0)
//   LEFTOVER  (no qty)  → ideal = prepared × 0.9
//   RAN_OUT   (+qty)    → ideal = prepared + shortfall
//   RAN_OUT   (no qty)  → ideal = prepared × 1.1
//
// Suggestion = recency-weighted average (weights 1, ½, ¼, …) of the
// ideal quantities from the last 8 same-weekday entries. Falls back to
// all-days history when fewer than 2 same-weekday entries exist, and to
// baseQty when there is no feedback at all.

import { Decimal } from "decimal.js";

export type PrepFeedbackValue = "LEFTOVER" | "JUST_RIGHT" | "RAN_OUT";

export interface PrepHistoryEntry {
  date: Date; // day the task was for (UTC date from @db.Date)
  preparedQty: number; // plannedQty ?? suggestedQty at the time
  feedback: PrepFeedbackValue;
  feedbackQty?: number | null; // amount left over / run short (optional)
}

export interface SuggestPrepQuantityInput {
  baseQty: number;
  targetDayOfWeek: number; // 0 = Sunday … 6 = Saturday (UTC)
  history: PrepHistoryEntry[];
}

const MAX_ENTRIES = 8;
const NO_QTY_STEP = 0.1; // ±10% when semáforo has no quantity

function idealQuantity(entry: PrepHistoryEntry): Decimal {
  const prepared = new Decimal(entry.preparedQty);
  const qty = entry.feedbackQty != null ? new Decimal(entry.feedbackQty) : null;

  switch (entry.feedback) {
    case "JUST_RIGHT":
      return prepared;
    case "LEFTOVER":
      return Decimal.max(0, qty ? prepared.minus(qty) : prepared.mul(1 - NO_QTY_STEP));
    case "RAN_OUT":
      return qty ? prepared.plus(qty) : prepared.mul(1 + NO_QTY_STEP);
  }
}

function weightedAverage(entries: PrepHistoryEntry[]): Decimal {
  let weighted = new Decimal(0);
  let totalWeight = new Decimal(0);
  let weight = new Decimal(1);

  for (const entry of entries) {
    weighted = weighted.plus(idealQuantity(entry).mul(weight));
    totalWeight = totalWeight.plus(weight);
    weight = weight.div(2);
  }

  return weighted.div(totalWeight);
}

export function suggestPrepQuantity(input: SuggestPrepQuantityInput): Decimal {
  const sorted = [...input.history].sort(
    (a, b) => b.date.getTime() - a.date.getTime()
  );

  const sameDow = sorted.filter(
    (e) => e.date.getUTCDay() === input.targetDayOfWeek
  );

  const pool = sameDow.length >= 2 ? sameDow : sorted;
  const entries = pool.slice(0, MAX_ENTRIES);

  if (entries.length === 0) return new Decimal(input.baseQty);

  return weightedAverage(entries).toDecimalPlaces(3);
}
