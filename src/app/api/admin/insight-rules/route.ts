import type {
  InsightRuleMetric,
  InsightRuleScope,
  InsightRuleSeverity,
} from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import {
  createInsightRule,
  deleteInsightRule,
  getInsightRuleEvaluations,
  updateInsightRule,
} from "@/services/intelligence/insight-rules";

const INSIGHT_RULE_METRICS = [
  "RECURRING_INGREDIENT_LEAKAGE",
  "RECURRENT_WASTE",
  "PURCHASE_SURGE",
  "SUPPLIER_PRICE_VOLATILITY",
  "BRANCH_VARIANCE",
] as const satisfies readonly InsightRuleMetric[];

const INSIGHT_RULE_SCOPES = ["RESTAURANT", "BRAND"] as const satisfies readonly InsightRuleScope[];
const INSIGHT_RULE_SEVERITIES = ["INFO", "WATCH", "CRITICAL"] as const satisfies readonly InsightRuleSeverity[];

const CreateRuleSchema = z.object({
  name: z.string().min(1).max(140),
  metric: z.enum(INSIGHT_RULE_METRICS),
  scope: z.enum(INSIGHT_RULE_SCOPES).optional(),
  severity: z.enum(INSIGHT_RULE_SEVERITIES).optional(),
  threshold: z.number().nonnegative(),
  minOccurrences: z.number().int().positive().optional(),
  note: z.string().nullable().optional(),
});

const UpdateRuleSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(140).optional(),
  metric: z.enum(INSIGHT_RULE_METRICS).optional(),
  scope: z.enum(INSIGHT_RULE_SCOPES).optional(),
  severity: z.enum(INSIGHT_RULE_SEVERITIES).optional(),
  threshold: z.number().nonnegative().optional(),
  minOccurrences: z.number().int().positive().optional(),
  note: z.string().nullable().optional(),
  isActive: z.boolean().optional(),
});

const DeleteRuleSchema = z.object({
  id: z.string().min(1),
});

export async function GET() {
  try {
    const { restaurantId, brandId, userId } = await requirePermission("settings:write");
    const data = await getInsightRuleEvaluations({ restaurantId, brandId, userId });
    return NextResponse.json(data);
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { restaurantId } = await requirePermission("settings:write");
    const body = await request.json();
    const parsed = CreateRuleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const rule = await createInsightRule({ restaurantId, ...parsed.data });
    return NextResponse.json(rule, { status: 201 });
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { restaurantId } = await requirePermission("settings:write");
    const body = await request.json();
    const parsed = UpdateRuleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const rule = await updateInsightRule({ restaurantId, ...parsed.data });
    return NextResponse.json(rule);
  } catch (error) {
    if (error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return handleTenantError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { restaurantId } = await requirePermission("settings:write");
    const body = await request.json();
    const parsed = DeleteRuleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    await deleteInsightRule(restaurantId, parsed.data.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return handleTenantError(error);
  }
}
