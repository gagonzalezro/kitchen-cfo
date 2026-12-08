import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ resolve: vi.fn(), create: vi.fn(), rateLimited: vi.fn() }));
vi.mock("@/lib/public-rate-limit", () => ({ publicBookingRateLimited: mocks.rateLimited }));
vi.mock("@/services/bookings/reservation-service", () => ({
  BookingsError: class BookingsError extends Error { status = 400; },
  resolvePublicBooking: mocks.resolve,
  publicCreateReservation: mocks.create,
}));
import { POST } from "@/app/api/bookings/public/[slug]/reservations/route";

function request(body: string) {
  return new NextRequest("http://localhost/api/bookings/public/demo/reservations", { method: "POST", headers: { "content-type": "application/json" }, body });
}
const params = { params: Promise.resolve({ slug: "demo" }) };

describe("public bookings HTTP mutation fuzzing", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.rateLimited.mockReturnValue(false); });
  it.each(["{", "null,", "", '[{"name":'])('rejects malformed JSON %j with a client error and no writes', async (body) => {
    const response = await POST(request(body), params);
    expect(mocks.resolve).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(response.status).toBe(400);
  });
  it.each([null, [], {}, { name: "A", partySize: 0 }, { name: "A", partySize: true }, { name: "A", partySize: 999 }].map((body) => [body]))("rejects invalid JSON value %j before service calls", async (body) => {
    const response = await POST(request(JSON.stringify(body)), params);
    expect(response.status).toBe(400);
    expect(mocks.resolve).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
