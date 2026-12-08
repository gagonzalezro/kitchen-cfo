// POST /api/bookings/public/[slug]/reservations — guest self-booking (no auth)

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { publicBookingRateLimited } from "@/lib/public-rate-limit";
import {
  BookingsError,
  publicCreateReservation,
  resolvePublicBooking,
} from "@/services/bookings/reservation-service";

const PublicCreateSchema = z.object({
  name: z.string().min(1).max(140),
  email: z.string().max(200).nullish(),
  phone: z.string().max(40).nullish(),
  partySize: z.number().int().positive().max(200),
  slotId: z.string().min(1).nullish(),
  scheduledAt: z.string().datetime().nullish(),
  notes: z.string().max(500).nullish(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  if (publicBookingRateLimited(request)) {
    return NextResponse.json({ error: "Too many requests. Please wait a minute." }, { status: 429 });
  }
  try {
    const { slug } = await params;
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    const parsed = PublicCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const ctx = await resolvePublicBooking(slug);
    const reservation = await publicCreateReservation(ctx, {
      name: parsed.data.name,
      email: parsed.data.email ?? null,
      phone: parsed.data.phone ?? null,
      partySize: parsed.data.partySize,
      slotId: parsed.data.slotId ?? null,
      scheduledAt: parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt) : null,
      notes: parsed.data.notes ?? null,
    });
    // Only the manage token leaves the server — it is the guest's cancel key.
    return NextResponse.json(
      {
        id: reservation.id,
        status: reservation.status,
        partySize: reservation.partySize,
        scheduledAt: reservation.scheduledAt,
        manageToken: reservation.manageToken,
        needsReview: reservation.status === "PENDING",
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof BookingsError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
