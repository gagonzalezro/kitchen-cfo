// src/domain/modules/module-policy.ts
// Kitchen CFO — Explicit per-module policies (pure, no I/O).
// What "paused" blocks, what "suspended" preserves, what missing data allows.

import type { ModuleId } from "@/domain/modules/module-catalog";

export interface ModulePolicy {
  moduleId: ModuleId;
  label: string;
  /** What the module resolves for the venue. */
  solves: string;
  /** Blocked while paused (operational preference off). */
  blockedWhilePaused: string[];
  /** Preserved while suspended (no contract). */
  preservedWhileSuspended: string[];
  /** Allowed with missing data (entry/import open, analysis limited). */
  allowedWithMissingData: string[];
  /** Other modules this one reads from (shared sources never stop for dependents). */
  dependsOn: ModuleId[];
  effectOfPausing: string;
}

export const MODULE_POLICIES: Record<ModuleId, ModulePolicy> = {
  FINANCIAL_CORE: {
    moduleId: "FINANCIAL_CORE",
    label: "Financial core",
    solves: "Weekly food-cost brief, variance decomposition and chef actions.",
    blockedWhilePaused: ["report generation", "scheduled automations", "narrative generation"],
    preservedWhileSuspended: ["report history", "imported purchases and sales"],
    allowedWithMissingData: ["enter and import data", "view history"],
    dependsOn: [],
    effectOfPausing: "No new reports or automations start; history and imports stay available.",
  },
  BOOKINGS: {
    moduleId: "BOOKINGS",
    label: "Bookings",
    solves: "Guest reservations within the venue's bookable capacity.",
    blockedWhilePaused: ["new reservations", "agent auto-confirm", "reminder automations"],
    preservedWhileSuspended: ["reservation ledger", "guest list", "capacity slots"],
    allowedWithMissingData: ["enter and import", "view ledger"],
    dependsOn: [],
    effectOfPausing: "Ledger stays readable; no new restricted operations are accepted.",
  },
  PREP: {
    moduleId: "PREP",
    label: "Prep",
    solves: "Daily prep quantities and station lists.",
    blockedWhilePaused: ["prep list generation", "planned-qty automations"],
    preservedWhileSuspended: ["prep items", "task history"],
    allowedWithMissingData: ["enter items", "view history"],
    dependsOn: ["FINANCIAL_CORE"],
    effectOfPausing: "No new prep generation; existing items and history stay.",
  },
  INTELLIGENCE: {
    moduleId: "INTELLIGENCE",
    label: "Intelligence",
    solves: "Cross-week Q&A, supplier scorecards and HQ overview.",
    blockedWhilePaused: ["scheduled intelligence runs", "Q&A automations"],
    preservedWhileSuspended: ["past insights", "imported evidence"],
    allowedWithMissingData: ["enter and import", "view past insights"],
    dependsOn: ["FINANCIAL_CORE"],
    effectOfPausing: "No new intelligence runs; past insights stay readable.",
  },
};

export function getModulePolicy(moduleId: ModuleId): ModulePolicy {
  return MODULE_POLICIES[moduleId];
}
