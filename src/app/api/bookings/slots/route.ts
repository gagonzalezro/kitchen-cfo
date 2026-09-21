// src/app/api/bookings/slots/route.ts
// GET  /api/bookings/slots?from=YYYY-MM-DD&to=YYYY-MM-DD — list slots
// POST /api/bookings/slots — create slot (blocked while SUSPENDED)

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { requireModuleRead, requireModuleWrite } from "@/services/modules/module-access-service";
import { BookingsError, createSlot, listSlots } from "@/services/bookings/reservation-service";

const CreateSlotSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
  startMinutes: z.number().int().min(0).max(1439),
  capacity: z.number().int().positive().max(500),
});

function parseDay(value: string | null, fallback: Date): Date {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return fallback;
  return new Date(`${value}T00:00:00.000Z`);
}

export async function GET(request: NextRequest) {
  try {
    const { restaurantId } = await requirePermission("bookings:read");
    await requireModuleRead(restaurantId, "BOOKINGS");
    const params = request.nextUrl.searchParams;
    const now = new Date();
    const from = parseDay(params.get("from"), now);
    const to = parseDay(params.get("to"), new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000));
    return NextResponse.json(await listSlots(restaurantId, from, to));
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { restaurantId } = await requirePermission("bookings:write");
    await requireModuleWrite(restaurantId, "BOOKINGS");
    const parsed = CreateSlotSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const slot = await createSlot(restaurantId, {
      date: new Date(`${parsed.data.date}T00:00:00.000Z`),
      startMinutes: parsed.data.startMinutes,
      capacity: parsed.data.capacity,
    });
    return NextResponse.json(slot, { status: 201 });
  } catch (error) {
    if (error instanceof BookingsError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return handleTenantError(error);
  }
}
