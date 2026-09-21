// src/domain/modules/module-catalog.ts
// Kitchen CFO — Module catalog (pure, no I/O).
// Code checks ModuleId, never plan names. See CONTEXT.md + ADR-0001.

export type ModuleId = "FINANCIAL_CORE" | "BOOKINGS" | "PREP" | "INTELLIGENCE";

export interface ModuleDefinition {
  id: ModuleId;
  /** Must match FeatureFlag.id in FLAG_DEFINITIONS. */
  flagId: string;
  label: string;
}

export const MODULE_DEFINITIONS: readonly ModuleDefinition[] = [
  { id: "FINANCIAL_CORE", flagId: "module.financialCore", label: "Financial core" },
  { id: "BOOKINGS", flagId: "module.bookings", label: "Bookings" },
  { id: "PREP", flagId: "module.prep", label: "Prep" },
  { id: "INTELLIGENCE", flagId: "module.intelligence", label: "Intelligence" },
] as const;

export const MODULE_FLAG_BY_ID: Record<ModuleId, string> = {
  FINANCIAL_CORE: "module.financialCore",
  BOOKINGS: "module.bookings",
  PREP: "module.prep",
  INTELLIGENCE: "module.intelligence",
};
