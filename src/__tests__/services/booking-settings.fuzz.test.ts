import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ upsert: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), transaction: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock("@/services/modules/module-access-service", () => ({
  assertReservationCreateAllowed: vi.fn(), getModuleAccess: vi.fn(), requireModuleWrite: vi.fn(),
}));
import { updateBookingSettings } from "@/services/bookings/reservation-service";

describe("booking settings combinations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.upsert.mockResolvedValue({});
    mocks.findUnique.mockResolvedValue(null);
    mocks.findFirst.mockResolvedValue(null);
    mocks.transaction.mockImplementation((callback) => callback({ bookingSettings: mocks }));
  });
  it.each([
    ["party limits", { minPartySize: 8, maxPartySize: 2 }],
    ["advance window", { minAdvanceHours: 168, maxAdvanceDays: 1 }],
  ])("rejects contradictory %s before storing it", async (_label, settings) => {
    await expect(updateBookingSettings("test-restaurant", settings)).rejects.toThrow();
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
  it.each([
    [{ minPartySize: 9 }, { minPartySize: 1, maxPartySize: 8, minAdvanceHours: 2, maxAdvanceDays: 30 }],
    [{ maxAdvanceDays: 1 }, { minPartySize: 1, maxPartySize: 8, minAdvanceHours: 48, maxAdvanceDays: 30 }],
  ])("rejects a partial update conflicting with saved settings", async (input, existing) => {
    mocks.findUnique.mockResolvedValue(existing);
    await expect(updateBookingSettings("test-restaurant", input)).rejects.toThrow();
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
  it("checks defaults for new settings and uses a serializable transaction", async () => {
    await expect(updateBookingSettings("test-restaurant", { minPartySize: 9 })).rejects.toThrow();
    expect(mocks.upsert).not.toHaveBeenCalled();
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
  });
  it("stores a compatible partial update", async () => {
    mocks.findUnique.mockResolvedValue({ minPartySize: 1, maxPartySize: 8, minAdvanceHours: 2, maxAdvanceDays: 30 });
    await updateBookingSettings("test-restaurant", { maxPartySize: 10 });
    expect(mocks.upsert).toHaveBeenCalledOnce();
  });
});
