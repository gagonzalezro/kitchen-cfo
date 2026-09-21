// POST /api/bookings/public/[slug]/reservations/[token]/cancel — guest cancel (no auth)
// Cutoff rules enforced in the service (actor GUEST).

import { NextRequest, NextResponse } from "next/server";
import { publicBookingRateLimited } from "@/lib/public-rate-limit";
import {
  BookingsError,
  publicCancelReservation,
  resolvePublicBooking,
} from "@/services/bookings/reservation-service";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string; token: string }> }
) {
  if (publicBookingRateLimited(request)) {
    return NextResponse.json({ error: "Too many requests. Please wait a minute." }, { status: 429 });
  }
  try {
    const { slug, token } = await params;
    const ctx = await resolvePublicBooking(slug);
    const r = await publicCancelReservation(ctx, token);
    return NextResponse.json({ status: r?.status ?? "CANCELLED" });
  } catch (error) {
    if (error instanceof BookingsError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
