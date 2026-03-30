import type { ActionMemoryKind, ActionMemoryStatus, Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import {
  listActionMemories,
  upsertActionMemory,
  updateActionMemoryStatus,
} from "@/services/intelligence/action-memory";

const ACTION_MEMORY_KINDS = ["INGREDIENT", "SUPPLIER", "HQ"] as const satisfies readonly ActionMemoryKind[];
const ACTION_MEMORY_STATUSES = [
  "WATCH",
  "ACCEPTED",
  "RESOLVED",
  "FALSE_POSITIVE",
] as const satisfies readonly ActionMemoryStatus[];

const CreateMemorySchema = z.object({
  kind: z.enum(ACTION_MEMORY_KINDS),
  memoryKey: z.string().min(1),
  title: z.string().min(1).max(140),
  entityId: z.string().nullable().optional(),
  entityName: z.string().min(1).max(120),
  impactAud: z.number().nonnegative().optional(),
  occurrences: z.number().int().positive().optional(),
  firstSeenWeek: z.string().nullable().optional(),
  lastSeenWeek: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
});

const UpdateMemorySchema = z.object({
  id: z.string().min(1),
  status: z.enum(ACTION_MEMORY_STATUSES),
  note: z.string().nullable().optional(),
});

export async function GET(request: NextRequest) {
  try {
    const { restaurantId } = await requirePermission("reports:view");
    const kindParam = request.nextUrl.searchParams.get("kind");
    const kind = kindParam && ACTION_MEMORY_KINDS.includes(kindParam as ActionMemoryKind)
      ? (kindParam as ActionMemoryKind)
      : undefined;

    const data = await listActionMemories(restaurantId, kind);
    return NextResponse.json(data);
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { restaurantId } = await requirePermission("settings:write");
    const body = await request.json();
    const parsed = CreateMemorySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const data = await upsertActionMemory({
      restaurantId,
      ...parsed.data,
      metadata: (parsed.data.metadata ?? null) as Prisma.InputJsonValue | null,
    });
    return NextResponse.json(data);
  } catch (error) {
    if (error instanceof Error && error.message === "Validation failed") {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return handleTenantError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { restaurantId } = await requirePermission("settings:write");
    const body = await request.json();
    const parsed = UpdateMemorySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const data = await updateActionMemoryStatus({
      restaurantId,
      ...parsed.data,
    });
    return NextResponse.json(data);
  } catch (error) {
    if (error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return handleTenantError(error);
  }
}
