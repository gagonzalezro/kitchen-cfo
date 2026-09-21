// GET /api/bookings/public/[slug]/info — restaurant name + booking rules (no auth)

import { NextRequest, NextResponse } from "next/server";
import { publicBookingRateLimited } from "@/lib/public-rate-limit";
import { BookingsError, resolvePublicBooking } from "@/services/bookings/reservation-service";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  if (publicBookingRateLimited(_request)) {
    return NextResponse.json({ error: "Too many requests. Please wait a minute." }, { status: 429 });
  }
  try {
    const { slug } = await params;
    const ctx = await resolvePublicBooking(slug);
    return NextResponse.json({ restaurantName: ctx.restaurantName, rules: ctx.rules });
  } catch (error) {
    if (error instanceof BookingsError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
