// src/app/api/admin/feature-flags/route.ts
// GET  /api/admin/feature-flags — list all flags with current state for restaurant
// POST /api/admin/feature-flags — set or reset a flag override

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { FLAG_DEFINITIONS } from "@/domain/config/feature-flags";
import {
  resolveFlags,
  setFlagOverride,
  resetFlagOverride,
} from "@/services/feature-flags/feature-flag-service";
import { prisma } from "@/lib/db";

const SetFlagSchema = z.object({
  flagId: z.string().min(1),
  /** null = reset to default; boolean = set override */
  enabled: z.boolean().nullable(),
});

export async function GET() {
  try {
    const { restaurantId } = await requirePermission("admin:all");

    const [{ flags }, overrideRows] = await Promise.all([
      resolveFlags(restaurantId),
      prisma.restaurantFeatureFlag.findMany({
        where: { restaurantId },
        select: { flagId: true, enabled: true },
      }),
    ]);

    const overrideMap = new Map(overrideRows.map((r) => [r.flagId, r.enabled]));

    const result = FLAG_DEFINITIONS.map((def) => ({
      id: def.id,
      description: def.description,
      category: def.category,
      defaultOn: def.defaultOn,
      enabled: flags[def.id] ?? def.defaultOn,
      hasOverride: overrideMap.has(def.id),
      overrideValue: overrideMap.has(def.id) ? overrideMap.get(def.id) : null,
    }));

    return NextResponse.json(result);
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { restaurantId } = await requirePermission("admin:all");

    const body = await request.json();
    const parsed = SetFlagSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { flagId, enabled } = parsed.data;

    // Validate flagId is known
    if (!FLAG_DEFINITIONS.find((f) => f.id === flagId)) {
      return NextResponse.json(
        { error: `Unknown flag: ${flagId}` },
        { status: 400 }
      );
    }

    if (enabled === null) {
      await resetFlagOverride(restaurantId, flagId);
      return NextResponse.json({ flagId, reset: true });
    }

    await setFlagOverride(restaurantId, flagId, enabled);
    return NextResponse.json({ flagId, enabled });
  } catch (error) {
    return handleTenantError(error);
  }
}
