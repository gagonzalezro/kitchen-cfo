// src/application/usecases/reports/validate-report-readiness.ts
// Richer pre-flight check before running the report pipeline.
//
// Returns:
//  - errors: fatal blockers (pipeline will not run)
//  - warnings: non-fatal signals (DCI will be LOW/MEDIUM but engine runs)
//  - dciEstimate: estimated DCI given current data coverage

import { prisma } from "@/lib/db";
import { RULES } from "@/domain/config/rules";

export interface ReadinessResult {
  canGenerate: boolean;
  errors: string[];
  warnings: string[];
  salesDaysCount: number;
  purchaseCoverage: number; // 0-100
  recipeCoveragePct: number; // 0-100
  dciEstimate: "HIGH" | "MEDIUM" | "LOW";
  /**
   * Bootstrap mode: purchases exist but recipe coverage is below the abort
   * threshold. The report runs day-1 in INGREDIENT_INTELLIGENCE with DCI LOW
   * and benchmark comparison instead of being blocked.
   */
  isBootstrap: boolean;
}

export async function validateReportReadiness(
  restaurantId: string,
  brandId: string,
  weekStart: string,
  weekEnd: string
): Promise<ReadinessResult> {
  const startDate = new Date(weekStart);
  const endDate = new Date(weekEnd);

  const [salesDates, purchaseCount, soldPosItemIds, activeIngCount] =
    await Promise.all([
      // Distinct sales days in range
      prisma.salesLine.findMany({
        where: {
          salesBatch: { restaurantId },
          date: { gte: startDate, lte: endDate },
        },
        select: { date: true },
        distinct: ["date"],
      }),

      // Purchase batches in range (any purchase counts)
      prisma.purchaseBatch.count({
        where: {
          restaurantId,
          invoiceDate: { gte: startDate, lte: endDate },
        },
      }),

      // Distinct POS item IDs actually sold in this period
      prisma.salesLine.findMany({
        where: {
          salesBatch: { restaurantId },
          date: { gte: startDate, lte: endDate },
          revenue: { gt: 0 },
        },
        select: { posItemId: true },
        distinct: ["posItemId"],
      }),

      // Active ingredients
      prisma.ingredient.count({
        where: { restaurantId: brandId, isActive: true },
      }),
    ]);

  // Recipe coverage: of POS items sold this week, how many have recipes?
  const posItemCount = soldPosItemIds.length;
  const soldIds = soldPosItemIds.map((r) => r.posItemId);
  const mappedPosCount =
    posItemCount > 0
      ? await prisma.posItem.count({
          where: {
            id: { in: soldIds },
            isActive: true,
            recipes: { some: {} },
          },
        })
      : 0;

  const errors: string[] = [];
  const warnings: string[] = [];
  const salesDaysCount = salesDates.length;
  let isBootstrap = false;

  // ── Fatal checks ──────────────────────────────────────────────────────────
  if (salesDaysCount === 0) {
    errors.push(`No sales data for ${weekStart} → ${weekEnd}`);
  }

  if (activeIngCount === 0) {
    errors.push("No active ingredients found. Add ingredients before generating a report.");
  }

  // ── Recipe coverage ──────────────────────────────────────────────────────
  const recipeCoveragePct =
    posItemCount > 0 ? Math.round((mappedPosCount / posItemCount) * 100) : 0;

  if (
    posItemCount > 0 &&
    recipeCoveragePct < RULES.RECIPE_COVERAGE_ABORT_PCT
  ) {
    if (purchaseCount > 0) {
      // Bootstrap: invoices + sales exist but no recipes yet. Don't block —
      // run day-1 in INGREDIENT_INTELLIGENCE with DCI LOW + benchmark compare.
      isBootstrap = true;
      warnings.push(
        `Recipe coverage ${recipeCoveragePct}% is below ${RULES.RECIPE_COVERAGE_ABORT_PCT}% — ` +
          `running in bootstrap mode (INGREDIENT_INTELLIGENCE, DCI LOW). ` +
          `Cost pressure is compared against the industry reference until recipe history exists.`
      );
    } else {
      errors.push(
        `Recipe coverage ${recipeCoveragePct}% is below the minimum threshold (${RULES.RECIPE_COVERAGE_ABORT_PCT}%). ` +
          `Map at least ${RULES.RECIPE_COVERAGE_ABORT_PCT}% of active POS items to recipes.`
      );
    }
  } else if (
    posItemCount > 0 &&
    recipeCoveragePct < RULES.RECIPE_COVERAGE_WARNING_PCT
  ) {
    warnings.push(
      `Recipe coverage is ${recipeCoveragePct}% — engine will run in ` +
        (recipeCoveragePct >= RULES.MODE_RECIPE_COVERAGE_LIGHT
          ? "RECIPE_LIGHT"
          : "INGREDIENT_INTELLIGENCE") +
        " mode with limited variance analysis."
    );
  }

  // ── Purchase coverage warnings ────────────────────────────────────────────
  const purchaseCoverage = purchaseCount > 0 ? 100 : 0;

  if (purchaseCount === 0) {
    warnings.push(
      "No purchase invoices uploaded for this week — food cost will be based on prior pricing only. DCI will be LOW."
    );
  }

  // ── Sales days warning ────────────────────────────────────────────────────
  if (salesDaysCount > 0 && salesDaysCount < 5) {
    warnings.push(
      `Only ${salesDaysCount} of 7 sales days have data — DCI may be MEDIUM or LOW.`
    );
  }

  // ── DCI estimate ──────────────────────────────────────────────────────────
  let dciEstimate: ReadinessResult["dciEstimate"];
  if (salesDaysCount >= 7 && purchaseCoverage >= 90) {
    dciEstimate = "HIGH";
  } else if (salesDaysCount >= 5 && purchaseCoverage >= 70) {
    dciEstimate = "MEDIUM";
  } else {
    dciEstimate = "LOW";
  }

  return {
    canGenerate: errors.length === 0,
    errors,
    warnings,
    salesDaysCount,
    purchaseCoverage,
    recipeCoveragePct,
    dciEstimate,
    isBootstrap,
  };
}
