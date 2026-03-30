// src/infrastructure/repositories/catalog-repository.ts
// Thin Prisma wrappers for shared catalog entities (Ingredient, Recipe, Supplier).
// All catalog queries use brandId (shared across brand branches).

import { prisma } from "@/lib/db";

export const catalogRepository = {
  // ── Ingredients ─────────────────────────────────────────────────────────

  /** Active ingredients for a brand, with pack count. */
  listActiveIngredients(brandId: string) {
    return prisma.ingredient.findMany({
      where: { restaurantId: brandId, isActive: true },
      orderBy: { name: "asc" },
    });
  },

  /** Find ingredient by id within a brand. */
  findIngredient(brandId: string, ingredientId: string) {
    return prisma.ingredient.findFirst({
      where: { id: ingredientId, restaurantId: brandId },
    });
  },

  // ── Recipes ──────────────────────────────────────────────────────────────

  /** Active recipes with their ingredient lines. */
  listActiveRecipes(brandId: string) {
    return prisma.recipe.findMany({
      where: { restaurantId: brandId, isActive: true },
      include: {
        ingredients: {
          include: { ingredient: { select: { name: true, baseUnit: true } } },
        },
        posItems: { select: { posItemId: true } },
      },
      orderBy: { name: "asc" },
    });
  },

  /** Count POS items with at least one recipe mapping (brand-scoped). */
  async countMappedPosItems(brandId: string) {
    const result = await prisma.posItem.count({
      where: {
        restaurantId: brandId,
        isActive: true,
        recipes: { some: {} },
      },
    });
    return result;
  },

  // ── Suppliers ────────────────────────────────────────────────────────────

  /** All suppliers for a brand. */
  listSuppliers(brandId: string) {
    return prisma.supplier.findMany({
      where: { restaurantId: brandId },
      orderBy: { name: "asc" },
    });
  },
};
