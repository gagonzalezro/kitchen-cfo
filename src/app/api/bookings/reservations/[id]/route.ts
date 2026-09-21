// src/app/api/bookings/reservations/[id]/route.ts
// GET   /api/bookings/reservations/[id] — single reservation + ledger
// PATCH /api/bookings/reservations/[id] — transition status (ledger appended)

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { requireModuleRead, requireModuleWrite } from "@/services/modules/module-access-service";
import {
  BookingsError,
  listReservationEvents,
  transitionReservation,
} from "@/services/bookings/reservation-service";

const ACTORS = ["GUEST", "STAFF", "AGENT", "SYSTEM"] as const;
const STATUSES = ["PENDING", "CONFIRMED", "CANCELLED", "NO_SHOW", "COMPLETED"] as const;

const TransitionSchema = z.object({
  toStatus: z.enum(STATUSES),
  actor: z.enum(ACTORS),
  reason: z.string().max(500).nullish(),
});

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { restaurantId } = await requirePermission("bookings:read");
    await requireModuleRead(restaurantId, "BOOKINGS");
    const { id } = await params;
    const reservation = await prisma.reservation.findFirst({
      where: { id, restaurantId },
      include: { guest: true, slot: true },
    });
    if (!reservation) {
      return NextResponse.json({ error: "Reservation not found" }, { status: 404 });
    }
    const events = await listReservationEvents(restaurantId, id);
    return NextResponse.json({ reservation, events });
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { restaurantId } = await requirePermission("bookings:write");
    await requireModuleWrite(restaurantId, "BOOKINGS");
    const { id } = await params;
    const parsed = TransitionSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const reservation = await transitionReservation(restaurantId, id, {
      toStatus: parsed.data.toStatus,
      actor: parsed.data.actor,
      reason: parsed.data.reason ?? null,
    });
    return NextResponse.json(reservation);
  } catch (error) {
    if (error instanceof BookingsError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return handleTenantError(error);
  }
}
