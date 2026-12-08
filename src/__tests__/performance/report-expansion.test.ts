import { beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  restaurant: { findUniqueOrThrow: vi.fn() },
  salesLine: { findMany: vi.fn() },
  purchaseBatch: { findMany: vi.fn() },
  ingredient: { findMany: vi.fn() },
  weeklyReport: { findFirst: vi.fn() },
  recipe: { findMany: vi.fn() },
}));
vi.mock("@/lib/db", () => ({ prisma: db }));
import { fetchReportData } from "@/app/api/reports/_queries";

beforeEach(() => {
  vi.resetAllMocks();
  db.restaurant.findUniqueOrThrow.mockResolvedValue({ id: "r", name: "R", foodCostTargetPct: 30 });
  db.purchaseBatch.findMany.mockResolvedValue([]);
  db.ingredient.findMany.mockResolvedValue([]);
  db.weeklyReport.findFirst.mockResolvedValue(null);
});

it("reuses the same POS expansion, preserving factors, subrecipes and cycle guard", async () => {
  const mapping = [{ recipeId: "a", recipeFactor: 2 }];
  db.salesLine.findMany.mockResolvedValue([
    { date: new Date("2026-12-01"), posItemId: "p", quantity: 1, revenue: 10, posItem: { recipes: mapping } },
    { date: new Date("2026-12-02"), posItemId: "p", quantity: 2, revenue: 20, posItem: { recipes: mapping } },
  ]);
  const ingredient = (id: string, quantityEP: number) => ({ ingredientId: id, quantityEP, yieldPctOverride: null, ingredient: { defaultYieldPct: 80 } });
  db.recipe.findMany.mockResolvedValue([
    { id: "a", yieldServings: 1, ingredients: [ingredient("i1", 3)], subRecipes: [{ subRecipeId: "b", quantity: 3 }] },
    { id: "b", yieldServings: 2, ingredients: [ingredient("i2", 4)], subRecipes: [{ subRecipeId: "a", quantity: 1 }] },
  ]);
  const result = await fetchReportData("r", "r", "2026-12-01", "2026-12-07");
  expect(result.salesLines[0].recipeIngredients).toEqual([
    { ingredientId: "i1", quantityEP: 3, recipeFactor: 2, yieldPct: 80 },
    { ingredientId: "i2", quantityEP: 4, recipeFactor: 3, yieldPct: 80 },
  ]);
  expect(result.salesLines[1].recipeIngredients).toEqual(result.salesLines[0].recipeIngredients);
  expect(result.salesLines[1].recipeIngredients).toBe(result.salesLines[0].recipeIngredients);
});
