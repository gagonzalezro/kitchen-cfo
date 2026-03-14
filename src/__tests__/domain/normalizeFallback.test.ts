import { describe, it, expect } from "vitest";
import { tryNormalizeFallback } from "@/domain/purchases/normalize";
import { scoreAllCandidates, type IngredientLite } from "@/domain/purchases/matcher";

const ingredients: IngredientLite[] = [
  {
    id: "ing-strawberry-syrup",
    name: "Strawberry Syrup",
    baseUnit: "L",
    conversions: null,
  },
  {
    id: "ing-syrup-strawberry",
    name: "Syrup - Strawberry",
    baseUnit: "KG",
    conversions: { "strawberry syrup 900g": 0.9 },
  },
  {
    id: "ing-unrelated",
    name: "Chicken Breast",
    baseUnit: "KG",
    conversions: null,
  },
];

describe("scoreAllCandidates", () => {
  it("returns candidates sorted by score descending", () => {
    const { candidates } = scoreAllCandidates("Strawberry Syrup 900g", ingredients);

    expect(candidates.length).toBeGreaterThanOrEqual(2);
    // Top candidate: exact match "Strawberry Syrup" (score 1000)
    expect(candidates[0].ingredient.id).toBe("ing-strawberry-syrup");
    expect(candidates[0].score).toBe(1000);
    // Second candidate: conversion_key match "Syrup - Strawberry" (score 900)
    expect(candidates[1].ingredient.id).toBe("ing-syrup-strawberry");
    expect(candidates[1].score).toBe(900);
  });

  it("excludes ingredients with score 0", () => {
    const { candidates } = scoreAllCandidates("Strawberry Syrup 900g", ingredients);
    const chickenCandidate = candidates.find((c) => c.ingredient.id === "ing-unrelated");
    expect(chickenCandidate).toBeUndefined();
  });
});

describe("tryNormalizeFallback", () => {
  it("falls back to alternative candidate when top match fails normalization", () => {
    // "Strawberry Syrup 900g" → top match is "Strawberry Syrup" (L, no conversions)
    // Normalization KG→L fails. Fallback should find "Syrup - Strawberry" (KG, has conversion).
    const { candidates } = scoreAllCandidates("Strawberry Syrup 900g", ingredients);

    const fallback = tryNormalizeFallback({
      candidates,
      failedIngredientId: "ing-strawberry-syrup",
      quantityAP: 2,
      unit: "KG",
      totalCost: 50,
    });

    expect(fallback).not.toBeNull();
    expect(fallback!.ingredientId).toBe("ing-syrup-strawberry");
    expect(fallback!.ingredientName).toBe("Syrup - Strawberry");
    expect(fallback!.score).toBe(900);
    // 2 KG direct match to KG base unit
    expect(fallback!.normResult.baseQuantity.toNumber()).toBe(2);
    expect(fallback!.normResult.baseUnitCost.toNumber()).toBe(25); // 50/2
  });

  it("returns null when no alternative can normalize", () => {
    // Only candidates that also have incompatible units
    const incompatible: IngredientLite[] = [
      { id: "a", name: "Strawberry Syrup", baseUnit: "L", conversions: null },
      { id: "b", name: "Syrup Strawberry", baseUnit: "EACH", conversions: null },
    ];
    const { candidates } = scoreAllCandidates("Strawberry Syrup", incompatible);

    const fallback = tryNormalizeFallback({
      candidates,
      failedIngredientId: "a",
      quantityAP: 2,
      unit: "KG",
      totalCost: 50,
    });

    expect(fallback).toBeNull();
  });

  it("respects minScore threshold", () => {
    const { candidates } = scoreAllCandidates("Strawberry Syrup 900g", ingredients);

    // Set minScore higher than the fallback candidate's score (900)
    const fallback = tryNormalizeFallback({
      candidates,
      failedIngredientId: "ing-strawberry-syrup",
      quantityAP: 2,
      unit: "KG",
      totalCost: 50,
      minScore: 950,
    });

    expect(fallback).toBeNull();
  });

  it("skips candidates that also fail normalization", () => {
    const mixed: IngredientLite[] = [
      { id: "a", name: "Strawberry Syrup", baseUnit: "L", conversions: null },
      { id: "b", name: "Strawberry Sauce", baseUnit: "EACH", conversions: null }, // also fails KG→EACH
      { id: "c", name: "Syrup - Strawberry", baseUnit: "KG", conversions: { "strawberry syrup 900g": 0.9 } },
    ];
    const { candidates } = scoreAllCandidates("Strawberry Syrup 900g", mixed);

    const fallback = tryNormalizeFallback({
      candidates,
      failedIngredientId: "a",
      quantityAP: 2,
      unit: "KG",
      totalCost: 50,
    });

    expect(fallback).not.toBeNull();
    expect(fallback!.ingredientId).toBe("c");
  });
});
