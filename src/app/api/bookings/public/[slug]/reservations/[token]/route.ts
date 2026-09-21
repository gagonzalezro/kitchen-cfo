// GET /api/bookings/public/[slug]/reservations/[token] — guest view (no auth)

import { NextRequest, NextResponse } from "next/server";
import { publicBookingRateLimited } from "@/lib/public-rate-limit";
import {
  BookingsError,
  publicGetReservation,
  resolvePublicBooking,
} from "@/services/bookings/reservation-service";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string; token: string }> }
) {
  if (publicBookingRateLimited(request)) {
    return NextResponse.json({ error: "Too many requests. Please wait a minute." }, { status: 429 });
  }
  try {
    const { slug, token } = await params;
    const ctx = await resolvePublicBooking(slug);
    const r = await publicGetReservation(ctx, token);
    return NextResponse.json({
      status: r.status,
      partySize: r.partySize,
      scheduledAt: r.scheduledAt,
      guestName: r.guest.name,
      slot: r.slot ? { date: r.slot.date, startMinutes: r.slot.startMinutes } : null,
    });
  } catch (error) {
    if (error instanceof BookingsError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
