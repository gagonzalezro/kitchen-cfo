// src/__tests__/domain/feature-flags.test.ts
// Unit tests for feature flag definitions and resolution logic.
// Pure TS — no I/O, no Prisma, no mocks needed.

import { describe, it, expect } from "vitest";
import {
  FLAG_DEFINITIONS,
  FLAG_MAP,
  isFlagEnabled,
} from "@/domain/config/feature-flags";

// ── FLAG_DEFINITIONS contract ─────────────────────────────────────────────

describe("FLAG_DEFINITIONS", () => {
  it("contains at least 8 flags", () => {
    expect(FLAG_DEFINITIONS.length).toBeGreaterThanOrEqual(8);
  });

  it("every flag has a non-empty id, description, and category", () => {
    for (const f of FLAG_DEFINITIONS) {
      expect(f.id.length).toBeGreaterThan(0);
      expect(f.description.length).toBeGreaterThan(0);
      expect(["detector", "narrative", "engine"]).toContain(f.category);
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

  it("all detector flags default to ON", () => {
    const detectors = FLAG_DEFINITIONS.filter((f) => f.category === "detector");
    for (const f of detectors) {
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
    expect(isFlagEnabled("detector.priceVariance", {})).toBe(true);
    expect(isFlagEnabled("narrative.claude", {})).toBe(false);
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
