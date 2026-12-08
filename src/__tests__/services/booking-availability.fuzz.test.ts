import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const mocks = vi.hoisted(() => ({ resolve: vi.fn(), availability: vi.fn() }));
vi.mock("@/lib/public-rate-limit", () => ({ publicBookingRateLimited: () => false }));
vi.mock("@/services/bookings/reservation-service", () => ({
  BookingsError: class BookingsError extends Error { status = 400; },
  resolvePublicBooking: mocks.resolve,
  publicAvailability: mocks.availability,
}));
import { GET } from "@/app/api/bookings/public/[slug]/availability/route";

describe("public booking availability date mutations", () => {
  it.each(["2026-02-29", "2026-02-30", "2026-04-31"])('rejects impossible date %s', async (date) => {
    mocks.resolve.mockResolvedValue({ restaurantId: "test", rules: {} });
    mocks.availability.mockResolvedValue({ slots: [] });
    const response = await GET(new NextRequest(`http://localhost/api/bookings/public/demo/availability?date=${date}`), { params: Promise.resolve({ slug: "demo" }) });
    expect(response.status).toBe(400);
  });
});
