import { describe, it, expect } from "vitest";
import {
  observeSpendMovement,
  assessPriceChange,
  assessPriceChangeLines,
} from "@/domain/chef-actions/outcomeAssessment";

describe("outcome assessment — no invented causality", () => {
  it("lower spend with lower sales is INSUFFICIENT_EVIDENCE (volume unresolved)", () => {
    const obs = observeSpendMovement({
      priorSpendAud: 380,
      currentSpendAud: 260,
      priorSalesTotal: 2000,
      currentSalesTotal: 1300,
      ingredientName: "Chicken",
    });
    expect(obs.status).toBe("INSUFFICIENT_EVIDENCE");
    expect(obs.attributableBenefitAud).toBeNull();
    expect(obs.reason).toMatch(/volume/i);
  });

  it("missing spend is INSUFFICIENT_EVIDENCE with null benefit", () => {
    const obs = observeSpendMovement({
      priorSpendAud: null,
      currentSpendAud: 200,
      ingredientName: "Rice",
    });
    expect(obs).toMatchObject({
      status: "INSUFFICIENT_EVIDENCE",
      attributableBenefitAud: null,
    });
    expect(obs.reason).toMatch(/unresolved/i);
  });

  it("observed improvement never carries attributable benefit (legacy methodology)", () => {
    const obs = observeSpendMovement({
      priorSpendAud: 380,
      currentSpendAud: 260,
      priorSalesTotal: 2000,
      currentSalesTotal: 2000,
      ingredientName: "Chicken",
    });
    expect(obs.status).toBe("OBSERVED_IMPROVEMENT");
    expect(obs.attributableBenefitAud).toBeNull();
  });

  it("price-change methodology attributes only with same unit, verified price, eligible qty", () => {
    const ok = assessPriceChange({
      ingredientId: "ing-1",
      ingredientName: "Chicken",
      baselineUnit: "KG",
      currentUnit: "KG",
      baselinePriceAP: 22,
      currentPriceAP: 20,
      baselineLabel: "2026-03-02–2026-03-08",
      priceVerified: true,
      eligibleQtyAP: 15,
      conditionsComparable: true,
    });
    expect(ok.status).toBe("ATTRIBUTABLE_BENEFIT");
    expect(ok.attributableBenefitAud).toBeCloseTo(30, 2);

    const unitMismatch = assessPriceChange({
      ingredientId: "ing-1",
      ingredientName: "Chicken",
      baselineUnit: "KG",
      currentUnit: "EACH",
      baselinePriceAP: 22,
      currentPriceAP: 20,
      baselineLabel: "2026-03-02–2026-03-08",
      priceVerified: true,
      eligibleQtyAP: 15,
      conditionsComparable: true,
    });
    expect(unitMismatch.status).toBe("INSUFFICIENT_EVIDENCE");
    expect(unitMismatch.attributableBenefitAud).toBeNull();

    const unverified = assessPriceChange({
      ingredientId: "ing-1",
      ingredientName: "Chicken",
      baselineUnit: "KG",
      currentUnit: "KG",
      baselinePriceAP: 22,
      currentPriceAP: 20,
      baselineLabel: "2026-03-02–2026-03-08",
      priceVerified: false,
      eligibleQtyAP: 15,
      conditionsComparable: true,
    });
    expect(unverified.attributableBenefitAud).toBeNull();
  });

  it("price-change result is labelled estimate vs explicit baseline (not generalized)", () => {
    const ok = assessPriceChange({
      ingredientId: "ing-1",
      ingredientName: "Chicken",
      baselineUnit: "KG",
      currentUnit: "KG",
      baselinePriceAP: 22,
      currentPriceAP: 20,
      baselineLabel: "2026-03-02–2026-03-08",
      priceVerified: true,
      eligibleQtyAP: 10,
      conditionsComparable: true,
    });
    expect(ok.limitations.join(" ")).toMatch(/2026-03-02–2026-03-08/);
    expect(ok.methodology).toBe("price-change-v1");
  });
});

describe("E03: multi-line price-change math", () => {
  const base = {
    ingredientId: "ing-1",
    ingredientName: "Chicken",
    baseUnit: "KG",
    baselineLabel: "2026-09-07/2026-09-13",
  };
  it("22→20 AUD/kg × 15 kg = 30.00 AUD", () => {
    const r = assessPriceChangeLines({
      ...base,
      baselineLines: [{ baseUnitCost: 22, baseQuantity: 15 }],
      currentLines: [{ baseUnitCost: 20, baseQuantity: 15 }],
    });
    expect(r).toMatchObject({ status: "ATTRIBUTABLE_BENEFIT", attributableBenefitAud: 30 });
  });
  it("weights multiple baseline lines by quantity", () => {
    // (10kg×22 + 10kg×18)/20 = 20 baseline; current 20kg×19 → 20.00
    const r = assessPriceChangeLines({
      ...base,
      baselineLines: [
        { baseUnitCost: 22, baseQuantity: 10 },
        { baseUnitCost: 18, baseQuantity: 10 },
      ],
      currentLines: [{ baseUnitCost: 19, baseQuantity: 20 }],
    });
    expect(r.attributableBenefitAud).toBe(20);
  });
  it("nets dearer lines within the product/period (no cherry-picking)", () => {
    // baseline 20; current 10kg×19 (+10) and 10kg×21 (−10) → 0.00, no benefit
    const r = assessPriceChangeLines({
      ...base,
      baselineLines: [{ baseUnitCost: 20, baseQuantity: 10 }],
      currentLines: [
        { baseUnitCost: 19, baseQuantity: 10 },
        { baseUnitCost: 21, baseQuantity: 10 },
      ],
    });
    expect(r).toMatchObject({ status: "NO_OBSERVED_IMPROVEMENT", attributableBenefitAud: null });
  });
  it("rounds once at the end, not per line", () => {
    // 3 lines × (22 − 20.333) × 1kg = 5.001 → 5.00 (per-line rounding would differ)
    const r = assessPriceChangeLines({
      ...base,
      baselineLines: [{ baseUnitCost: 22, baseQuantity: 3 }],
      currentLines: [
        { baseUnitCost: 20.333, baseQuantity: 1 },
        { baseUnitCost: 20.333, baseQuantity: 1 },
        { baseUnitCost: 20.333, baseQuantity: 1 },
      ],
    });
    expect(r.attributableBenefitAud).toBe(5);
  });
  it.each([
    [{ baseUnitCost: NaN, baseQuantity: 1 }],
    [{ baseUnitCost: 20, baseQuantity: Infinity }],
    [{ baseUnitCost: 0, baseQuantity: 1 }],
    [{ baseUnitCost: 20, baseQuantity: -1 }],
  ])("rejects non-finite/non-positive evidence: %j", (lines) => {
    const r = assessPriceChangeLines({ ...base, baselineLines: [lines], currentLines: [{ baseUnitCost: 19, baseQuantity: 1 }] });
    expect(r).toMatchObject({ status: "INSUFFICIENT_EVIDENCE", attributableBenefitAud: null });
  });
  it("price rise yields no positive claim", () => {
    const r = assessPriceChangeLines({
      ...base,
      baselineLines: [{ baseUnitCost: 20, baseQuantity: 10 }],
      currentLines: [{ baseUnitCost: 22, baseQuantity: 10 }],
    });
    expect(r).toMatchObject({ status: "NO_OBSERVED_IMPROVEMENT", attributableBenefitAud: null });
  });
  it("unpersistable benefit fails closed", () => {
    const r = assessPriceChangeLines({
      ...base,
      baselineLines: [{ baseUnitCost: 1e12, baseQuantity: 1e6 }],
      currentLines: [{ baseUnitCost: 1, baseQuantity: 1e6 }],
    });
    expect(r).toMatchObject({ status: "INSUFFICIENT_EVIDENCE", attributableBenefitAud: null });
  });
});
