// src/app/api/admin/modules/[moduleId]/grant/route.ts
// POST — separate admin-only commercial grant flow (pilot / trial / contract).
// Requires admin:all so a venue can never self-grant a contract.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { MODULE_FLAG_BY_ID, type ModuleId } from "@/domain/modules/module-catalog";
import { grantModuleEntitlement } from "@/services/modules/module-management-service";

const MODULE_IDS = new Set(Object.keys(MODULE_FLAG_BY_ID));

const GrantSchema = z.object({
  origin: z.enum(["PILOT", "TRIAL", "CONTRACT", "MANUAL_GRANT"]),
  reason: z.string().max(500).nullish(),
  validFrom: z.string().date().nullish(),
  validUntil: z.string().date().nullish(),
  trialEndsAt: z.string().datetime().nullish(),
  notes: z.string().max(1000).nullish(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ moduleId: string }> },
) {
  try {
    const { restaurantId, userId } = await requirePermission("admin:all");
    const { moduleId } = await params;
    if (!MODULE_IDS.has(moduleId)) {
      return NextResponse.json({ error: "Unknown module" }, { status: 404 });
    }
    const parsed = GrantSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }
    // E01: date coherence. Strings are YYYY-MM-DD so lexicographic compare
    // is chronological. validUntil stays inclusive (see decideModuleAccess).
    if (
      parsed.data.validFrom &&
      parsed.data.validUntil &&
      parsed.data.validFrom > parsed.data.validUntil
    ) {
      return NextResponse.json(
        { error: "validFrom must be on or before validUntil" },
        { status: 400 },
      );
    }
    const granted = await grantModuleEntitlement({
      restaurantId,
      moduleId: moduleId as ModuleId,
      origin: parsed.data.origin,
      actor: userId,
      reason: parsed.data.reason ?? null,
      validFrom: parsed.data.validFrom ? new Date(parsed.data.validFrom) : null,
      validUntil: parsed.data.validUntil ? new Date(parsed.data.validUntil) : null,
      trialEndsAt: parsed.data.trialEndsAt ? new Date(parsed.data.trialEndsAt) : null,
      notes: parsed.data.notes ?? null,
    });
    const deduped = granted?.deduped ?? false;
    return NextResponse.json({ moduleId, granted: true, deduped }, { status: 201 });
  } catch (error) {
    return handleTenantError(error);
  }
}
