// src/app/api/prep/tasks/[id]/route.ts
// PATCH /api/prep/tasks/[id] — update planned qty, status, feedback, notes

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { requireModuleWrite } from "@/services/modules/module-access-service";
import { PrepNotFoundError, updatePrepTask } from "@/services/prep/prep-service";

const PREP_FEEDBACK = ["LEFTOVER", "JUST_RIGHT", "RAN_OUT"] as const;
const PREP_TASK_STATUS = ["PENDING", "DONE"] as const;

const UpdatePrepTaskSchema = z.object({
  plannedQty: z.number().min(0).nullable().optional(),
  status: z.enum(PREP_TASK_STATUS).optional(),
  feedback: z.enum(PREP_FEEDBACK).nullable().optional(),
  feedbackQty: z.number().min(0).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { restaurantId } = await requirePermission("prep:write");
    await requireModuleWrite(restaurantId, "PREP");
    const { id } = await params;
    const body = await request.json();
    const parsed = UpdatePrepTaskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const task = await updatePrepTask(restaurantId, id, parsed.data);
    return NextResponse.json(task);
  } catch (error) {
    if (error instanceof PrepNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    return handleTenantError(error);
  }
}
