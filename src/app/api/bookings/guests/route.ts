// src/app/api/bookings/guests/route.ts
// GET  /api/bookings/guests — list guests (read always allowed, even suspended)
// POST /api/bookings/guests — create guest (blocked while SUSPENDED)

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { requireModuleRead, requireModuleWrite } from "@/services/modules/module-access-service";
import { BookingsError, createGuest, listGuests } from "@/services/bookings/reservation-service";

const CreateGuestSchema = z.object({
  name: z.string().min(1).max(140),
  email: z.string().max(200).nullish(),
  phone: z.string().max(40).nullish(),
  notes: z.string().max(500).nullish(),
});

export async function GET() {
  try {
    const { restaurantId } = await requirePermission("bookings:read");
    await requireModuleRead(restaurantId, "BOOKINGS");
    return NextResponse.json(await listGuests(restaurantId));
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { restaurantId } = await requirePermission("bookings:write");
    await requireModuleWrite(restaurantId, "BOOKINGS");
    const parsed = CreateGuestSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const guest = await createGuest(restaurantId, parsed.data);
    return NextResponse.json(guest, { status: 201 });
  } catch (error) {
    if (error instanceof BookingsError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return handleTenantError(error);
  }
}
