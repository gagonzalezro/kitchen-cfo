// src/app/api/bookings/reservations/route.ts
// GET  /api/bookings/reservations?from=ISO&to=ISO&status=CONFIRMED — list
// POST /api/bookings/reservations — create (auto-CONFIRMED or PENDING per rules)

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { requireModuleRead, requireModuleWrite } from "@/services/modules/module-access-service";
import {
  BookingsError,
  createReservation,
  listReservations,
} from "@/services/bookings/reservation-service";

const ACTORS = ["GUEST", "STAFF", "AGENT", "SYSTEM"] as const;
const STATUSES = ["PENDING", "CONFIRMED", "CANCELLED", "NO_SHOW", "COMPLETED"] as const;

const CreateReservationSchema = z.object({
  guestId: z.string().min(1),
  partySize: z.number().int().positive().max(200),
  scheduledAt: z.string().datetime(),
  slotId: z.string().min(1).nullish(),
  notes: z.string().max(500).nullish(),
  createdBy: z.enum(ACTORS).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const { restaurantId } = await requirePermission("bookings:read");
    await requireModuleRead(restaurantId, "BOOKINGS");
    const params = request.nextUrl.searchParams;
    const fromRaw = params.get("from");
    const toRaw = params.get("to");
    const statusRaw = params.get("status");
    const status = STATUSES.includes(statusRaw as (typeof STATUSES)[number])
      ? (statusRaw as (typeof STATUSES)[number])
      : undefined;
    return NextResponse.json(
      await listReservations(restaurantId, {
        ...(fromRaw ? { from: new Date(fromRaw) } : {}),
        ...(toRaw ? { to: new Date(toRaw) } : {}),
        ...(status ? { status } : {}),
      })
    );
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { restaurantId } = await requirePermission("bookings:write");
    await requireModuleWrite(restaurantId, "BOOKINGS");
    const parsed = CreateReservationSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const reservation = await createReservation(restaurantId, {
      guestId: parsed.data.guestId,
      partySize: parsed.data.partySize,
      scheduledAt: new Date(parsed.data.scheduledAt),
      slotId: parsed.data.slotId ?? null,
      notes: parsed.data.notes ?? null,
      createdBy: parsed.data.createdBy,
    });
    return NextResponse.json(reservation, { status: 201 });
  } catch (error) {
    if (error instanceof BookingsError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return handleTenantError(error);
  }
}
