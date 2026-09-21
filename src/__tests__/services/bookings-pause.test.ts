import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  assertCreate: vi.fn(),
  getAccess: vi.fn(),
  requireWrite: vi.fn(),
  bookingSettings: { findUnique: vi.fn() },
  guest: { findFirst: vi.fn(), create: vi.fn() },
  reservation: { findFirst: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
  reservationEvent: { create: vi.fn() },
  capacitySlot: { findFirst: vi.fn() },
  txReservationCreate: vi.fn(),
  txEventCreate: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/services/modules/module-access-service", () => ({
  assertReservationCreateAllowed: mocks.assertCreate,
  getModuleAccess: mocks.getAccess,
  requireModuleWrite: mocks.requireWrite,
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    bookingSettings: mocks.bookingSettings,
    guest: mocks.guest,
    reservation: mocks.reservation,
    reservationEvent: mocks.reservationEvent,
    capacitySlot: mocks.capacitySlot,
    $transaction: mocks.transaction,
  },
}));

import {
  createReservation,
  publicCreateReservation,
  transitionReservation,
} from "@/services/bookings/reservation-service";

function denied() {
  const error = new Error("New BOOKINGS operations blocked: paused") as Error & {
    status: number;
    name: string;
  };
  error.status = 403;
  error.name = "TenantError";
  return error;
}

describe("E02/D02: paused Bookings blocks new reservations, staff keeps ledger", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.bookingSettings.findUnique.mockResolvedValue(null); // defaults
    mocks.transaction.mockImplementation(async (cb: (tx: unknown) => unknown) =>
      cb({
        reservation: { create: mocks.txReservationCreate },
        reservationEvent: { create: mocks.txEventCreate },
      }),
    );
  });

  it("private create while paused is denied with no rows written", async () => {
    mocks.assertCreate.mockRejectedValue(denied());
    mocks.guest.findFirst.mockResolvedValue({ id: "g-1" });
    const when = new Date("2026-09-21T12:00:00Z");
    await expect(
      createReservation(
        "rest-1",
        { guestId: "g-1", partySize: 2, scheduledAt: new Date(when.getTime() + 24 * 3600_000) },
        when,
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(mocks.assertCreate).toHaveBeenCalledWith("rest-1", "BOOKINGS");
    expect(mocks.txReservationCreate).not.toHaveBeenCalled();
    expect(mocks.txEventCreate).not.toHaveBeenCalled();
  });

  it("public create while paused is denied before the guest row is created", async () => {
    mocks.assertCreate.mockRejectedValue(denied());
    const when = new Date("2026-09-21T12:00:00Z");
    await expect(
      publicCreateReservation(
        { restaurantId: "rest-1", restaurantName: "Venue", rules: (await import("@/domain/bookings/booking-rules")).DEFAULT_BOOKING_RULES },
        { name: "New Guest", phone: "0400000000", partySize: 2, scheduledAt: new Date(when.getTime() + 24 * 3600_000) },
        when,
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(mocks.guest.create).not.toHaveBeenCalled();
    expect(mocks.txReservationCreate).not.toHaveBeenCalled();
  });

  it("guest/agent transition while paused is denied; staff can still manage", async () => {
    mocks.requireWrite.mockResolvedValue({ canWrite: true });
    mocks.getAccess.mockResolvedValue({ canWrite: true, canRunAutomation: false });
    mocks.reservation.findFirst.mockResolvedValue({ id: "r-1", status: "PENDING", scheduledAt: new Date("2026-09-25T10:00:00Z") });
    mocks.reservation.updateMany.mockResolvedValue({ count: 1 });

    await expect(
      transitionReservation("rest-1", "r-1", { toStatus: "CANCELLED", actor: "GUEST" }),
    ).rejects.toMatchObject({ status: 403 });
    expect(mocks.reservation.updateMany).not.toHaveBeenCalled();

    await transitionReservation("rest-1", "r-1", { toStatus: "CONFIRMED", actor: "STAFF" });
    expect(mocks.reservation.updateMany).toHaveBeenCalledOnce();
  });

  it("active module still accepts new reservations", async () => {
    mocks.assertCreate.mockResolvedValue({ canCreateReservation: true });
    mocks.guest.findFirst.mockResolvedValue({ id: "g-1" });
    mocks.txReservationCreate.mockResolvedValue({ id: "res-1", status: "CONFIRMED" });
    const when = new Date("2026-09-21T12:00:00Z");
    const res = await createReservation(
      "rest-1",
      { guestId: "g-1", partySize: 2, scheduledAt: new Date(when.getTime() + 24 * 3600_000) },
      when,
    );
    expect(res).toMatchObject({ id: "res-1" });
    expect(mocks.txEventCreate).toHaveBeenCalledOnce();
  });
});
