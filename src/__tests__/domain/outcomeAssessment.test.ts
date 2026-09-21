import { describe, it, expect } from "vitest";
import {
  observeSpendMovement,
  assessPriceChange,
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
