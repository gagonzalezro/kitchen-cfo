// src/__tests__/domain/feature-flags.test.ts
// Unit tests for feature flag definitions and resolution logic.
// Pure TS — no I/O, no Prisma, no mocks needed.

import { describe, it, expect } from "vitest";
import {
  FLAG_CATEGORY_ORDER,
  FLAG_DEFINITIONS,
  FLAG_MAP,
  isFlagEnabled,
} from "@/domain/config/feature-flags";

// ── FLAG_DEFINITIONS contract ─────────────────────────────────────────────

describe("FLAG_DEFINITIONS", () => {
  it("contains at least 13 flags", () => {
    expect(FLAG_DEFINITIONS.length).toBeGreaterThanOrEqual(17);
  });

  it("every flag has a non-empty id, description, and category", () => {
    for (const f of FLAG_DEFINITIONS) {
      expect(f.id.length).toBeGreaterThan(0);
      expect(f.description.length).toBeGreaterThan(0);
      expect(["module", "ai", "detector", "narrative", "engine"]).toContain(f.category);
    }
  });

  it("exports the expected category order", () => {
    expect(FLAG_CATEGORY_ORDER).toEqual(["module", "ai", "narrative", "detector", "engine"]);
  });

  it("all AI surface flags start with 'ai.'", () => {
    const aiFlags = FLAG_DEFINITIONS.filter((f) => f.category === "ai");
    for (const f of aiFlags) {
      expect(f.id.startsWith("ai.")).toBe(true);
    }
  });

  it("all module flags start with 'module.'", () => {
    const moduleFlags = FLAG_DEFINITIONS.filter((f) => f.category === "module");
    expect(moduleFlags.length).toBeGreaterThanOrEqual(4);
    for (const f of moduleFlags) {
      expect(f.id.startsWith("module.")).toBe(true);
    }
  });

  it("module.bookings defaults to OFF (opt-in per restaurant)", () => {
    const bookingsFlag = FLAG_DEFINITIONS.find((f) => f.id === "module.bookings");
    expect(bookingsFlag).toBeDefined();
    expect(bookingsFlag!.defaultOn).toBe(false);
  });

  it("existing modules default to ON to preserve behavior", () => {
    for (const id of ["module.financialCore", "module.prep", "module.intelligence"]) {
      const flag = FLAG_DEFINITIONS.find((f) => f.id === id);
      expect(flag).toBeDefined();
      expect(flag!.defaultOn).toBe(true);
    }
  });

  it("all detector flags start with 'detector.'", () => {
    const detectors = FLAG_DEFINITIONS.filter((f) => f.category === "detector");
    for (const f of detectors) {
      expect(f.id.startsWith("detector.")).toBe(true);
    }
  });

  it("all narrative flags start with 'narrative.'", () => {
    const narrative = FLAG_DEFINITIONS.filter((f) => f.category === "narrative");
    for (const f of narrative) {
      expect(f.id.startsWith("narrative.")).toBe(true);
    }
  });

  it("all engine flags start with 'engine.'", () => {
    const engine = FLAG_DEFINITIONS.filter((f) => f.category === "engine");
    for (const f of engine) {
      expect(f.id.startsWith("engine.")).toBe(true);
    }
  });

  it("has the 5 expected detector flags", () => {
    const ids = FLAG_DEFINITIONS.map((f) => f.id);
    expect(ids).toContain("ai.reportQa");
    expect(ids).toContain("ai.intelligenceSummary");
    expect(ids).toContain("ai.recipeAssistant");
    expect(ids).toContain("ai.purchaseScan");
    expect(ids).toContain("detector.priceVariance");
    expect(ids).toContain("detector.usageDrift");
    expect(ids).toContain("detector.recipeDrift");
    expect(ids).toContain("detector.prepLoss");
    expect(ids).toContain("detector.purchaseAnomalies");
  });

  it("narrative.claude defaults to OFF (deterministic is default)", () => {
    const claudeFlag = FLAG_DEFINITIONS.find((f) => f.id === "narrative.claude");
    expect(claudeFlag).toBeDefined();
    expect(claudeFlag!.defaultOn).toBe(false);
  });

  it("narrative.ollama defaults to OFF (explicit opt-in)", () => {
    const ollamaFlag = FLAG_DEFINITIONS.find((f) => f.id === "narrative.ollama");
    expect(ollamaFlag).toBeDefined();
    expect(ollamaFlag!.defaultOn).toBe(false);
  });

  it("all detector flags default to ON", () => {
    const detectors = FLAG_DEFINITIONS.filter((f) => f.category === "detector");
    for (const f of detectors) {
      expect(f.defaultOn).toBe(true);
    }
  });

  it("all AI surface flags default to ON", () => {
    const aiFlags = FLAG_DEFINITIONS.filter((f) => f.category === "ai");
    for (const f of aiFlags) {
      expect(f.defaultOn).toBe(true);
    }
  });
});

// ── FLAG_MAP contract ─────────────────────────────────────────────────────

describe("FLAG_MAP", () => {
  it("contains all FLAG_DEFINITIONS keyed by id", () => {
    for (const f of FLAG_DEFINITIONS) {
      expect(FLAG_MAP[f.id]).toBeDefined();
      expect(FLAG_MAP[f.id].id).toBe(f.id);
    }
  });

  it("has same length as FLAG_DEFINITIONS", () => {
    expect(Object.keys(FLAG_MAP).length).toBe(FLAG_DEFINITIONS.length);
  });
});

// ── isFlagEnabled ─────────────────────────────────────────────────────────

describe("isFlagEnabled", () => {
  it("returns defaultOn when no override exists", () => {
    expect(isFlagEnabled("ai.reportQa", {})).toBe(true);
    expect(isFlagEnabled("detector.priceVariance", {})).toBe(true);
    expect(isFlagEnabled("narrative.claude", {})).toBe(false);
    expect(isFlagEnabled("narrative.ollama", {})).toBe(false);
  });

  it("returns override value when override is true", () => {
    expect(isFlagEnabled("narrative.claude", { "narrative.claude": true })).toBe(true);
  });

  it("returns override value when override is false", () => {
    expect(isFlagEnabled("detector.priceVariance", { "detector.priceVariance": false })).toBe(false);
  });

  it("returns true for unknown flag id with no override (safe default)", () => {
    expect(isFlagEnabled("unknown.flag", {})).toBe(true);
  });

  it("returns override for unknown flag id when override is false", () => {
    expect(isFlagEnabled("unknown.flag", { "unknown.flag": false })).toBe(false);
  });

  it("override false for a defaultOn=true flag disables it", () => {
    const overrides = { "detector.usageDrift": false };
    expect(isFlagEnabled("detector.usageDrift", overrides)).toBe(false);
  });

  it("override true for a defaultOn=false flag enables it", () => {
    const overrides = { "narrative.claude": true };
    expect(isFlagEnabled("narrative.claude", overrides)).toBe(true);
  });

  it("allows enabling Ollama narrative mode via override", () => {
    const overrides = { "narrative.ollama": true };
    expect(isFlagEnabled("narrative.ollama", overrides)).toBe(true);
  });

  it("ignores overrides for unrelated flags", () => {
    const overrides = { "detector.prepLoss": false };
    expect(isFlagEnabled("detector.priceVariance", overrides)).toBe(true);
  });
});

// ── resolveFlags integration (pure — uses FLAG_DEFINITIONS only) ──────────

describe("resolveFlags (via isFlagEnabled)", () => {
  it("all detectors disabled when all override to false", () => {
    const detectors = FLAG_DEFINITIONS.filter((f) => f.category === "detector");
    const overrides = Object.fromEntries(detectors.map((f) => [f.id, false]));
    for (const f of detectors) {
      expect(isFlagEnabled(f.id, overrides)).toBe(false);
    }
  });

  it("disabledDetectors set has all 5 detector ids when all disabled", () => {
    const detectors = FLAG_DEFINITIONS.filter((f) => f.category === "detector");
    const overrides = Object.fromEntries(detectors.map((f) => [f.id, false]));

    const disabledDetectors = new Set<string>();
    for (const f of FLAG_DEFINITIONS) {
      if (f.category === "detector" && !isFlagEnabled(f.id, overrides)) {
        disabledDetectors.add(f.id);
      }
    }

    expect(disabledDetectors.size).toBe(5);
    expect(disabledDetectors.has("detector.priceVariance")).toBe(true);
    expect(disabledDetectors.has("detector.purchaseAnomalies")).toBe(true);
  });

  it("empty disabledDetectors when all flags use defaults", () => {
    const disabledDetectors = new Set<string>();
    for (const f of FLAG_DEFINITIONS) {
      if (f.category === "detector" && !isFlagEnabled(f.id, {})) {
        disabledDetectors.add(f.id);
      }
    }
    // All detectors default to ON, so none should be disabled
    expect(disabledDetectors.size).toBe(0);
  });
});
