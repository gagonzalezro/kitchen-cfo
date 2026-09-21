// GET /api/bookings/public/[slug]/availability?date=YYYY-MM-DD (no auth)

import { NextRequest, NextResponse } from "next/server";
import { publicBookingRateLimited } from "@/lib/public-rate-limit";
import {
  BookingsError,
  publicAvailability,
  resolvePublicBooking,
} from "@/services/bookings/reservation-service";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  if (publicBookingRateLimited(request)) {
    return NextResponse.json({ error: "Too many requests. Please wait a minute." }, { status: 429 });
  }
  try {
    const { slug } = await params;
    const dateRaw = request.nextUrl.searchParams.get("date");
    if (!dateRaw || !/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) {
      return NextResponse.json({ error: "date must be YYYY-MM-DD" }, { status: 400 });
    }
    const ctx = await resolvePublicBooking(slug);
    const availability = await publicAvailability(
      ctx.restaurantId,
      new Date(`${dateRaw}T00:00:00.000Z`)
    );
    return NextResponse.json({ rules: ctx.rules, ...availability });
  } catch (error) {
    if (error instanceof BookingsError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
