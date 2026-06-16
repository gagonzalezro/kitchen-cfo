import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { calculateWeeklyMetrics } from "@/domain/engine/calculateWeeklyMetrics";

// Public, pre-signup endpoint — guard against abuse / cost amplification.
// Best-effort per-IP limiter (per serverless instance; pair with the Vercel WAF
// for a hard global limit). Max 20 previews / minute / IP.
const PREVIEW_WINDOW_MS = 60_000;
const PREVIEW_MAX = 20;
const previewHits = new Map<string, { count: number; resetAt: number }>();

function clientIp(request: NextRequest): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "unknown";
}

function previewRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = previewHits.get(ip);
  if (!entry || now > entry.resetAt) {
    previewHits.set(ip, { count: 1, resetAt: now + PREVIEW_WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > PREVIEW_MAX;
}

const PreviewSchema = z.object({
  restaurantName: z.string().trim().min(1).default("ProfitLens Preview"),
  targetPct: z.number().min(1).max(99),
  weeklyRevenue: z.number().positive(),
  criticalIngredientName: z.string().trim().min(1),
  baseUnit: z.enum(["KG", "G", "L", "ML", "EACH"]),
  yieldPct: z.number().min(1).max(100),
  basePrice: z.number().min(0),
  portionQty: z.number().positive(),
});

export async function POST(request: NextRequest) {
  if (previewRateLimited(clientIp(request))) {
    return NextResponse.json(
      { error: "Too many preview requests. Please wait a minute." },
      { status: 429 },
    );
  }

  const body = await request.json();
  const parsed = PreviewSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const input = parsed.data;
  const metrics = calculateWeeklyMetrics({
    restaurant: {
      id: "onboarding-preview",
      name: input.restaurantName,
      foodCostTargetPct: input.targetPct,
    },
    weekStart: "2026-04-06",
    weekEnd: "2026-04-12",
    salesDaysCount: 7,
    salesLines: [
      {
        date: "2026-04-06",
        posItemId: "preview-item",
        quantity: 100,
        revenue: input.weeklyRevenue,
        recipeIngredients: [
          {
            ingredientId: "preview-ingredient",
            quantityEP: input.portionQty,
            recipeFactor: 1,
            yieldPct: input.yieldPct,
          },
        ],
      },
    ],
    purchaseLines: [
      {
        ingredientId: "preview-ingredient",
        baseQuantity: Number(((input.portionQty / (input.yieldPct / 100)) * 110).toFixed(4)),
        baseUnitCost: input.basePrice,
        totalCost: Number(
          (((input.portionQty / (input.yieldPct / 100)) * 110) * input.basePrice).toFixed(4),
        ),
      },
    ],
    ingredients: [
      {
        id: "preview-ingredient",
        name: input.criticalIngredientName,
        baseUnit: input.baseUnit,
        defaultYieldPct: input.yieldPct,
        currentPriceAP: input.basePrice,
      },
    ],
  });

  return NextResponse.json(metrics);
}
