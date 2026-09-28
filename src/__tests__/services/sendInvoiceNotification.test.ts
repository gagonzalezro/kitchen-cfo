import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  send: vi.fn(),
}));

vi.mock("resend", () => ({
  Resend: class {
    emails = { send: mocks.send };
  },
}));

import {
  sendInvoiceProcessedNotification,
} from "@/services/email/sendInvoiceNotification";

const PROPS = {
  restaurantName: "Test Venue",
  supplierName: "Bidfood",
  invoiceDate: "2026-09-01",
  invoiceRef: "INV-1",
  batchId: "batch_1",
  totalCostAud: 125,
  matchedCount: 1,
  unmatchedCount: 0,
  unmatchedItems: [],
};

describe("P01/P03: sendInvoiceProcessedNotification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.RESEND_API_KEY = "re_test_key";
  });

  it("accepts a provider id and forwards the idempotency key", async () => {
    mocks.send.mockResolvedValueOnce({ data: { id: "msg_1" }, error: null });
    const result = await sendInvoiceProcessedNotification("owner@venue.com", PROPS, {
      idempotencyKey: "inbound-invoice:batch_1",
    });
    expect(result).toEqual({ success: true, id: "msg_1" });
    expect(mocks.send).toHaveBeenCalledOnce();
    const [, options] = mocks.send.mock.calls[0] as [unknown, { idempotencyKey?: string }];
    expect(options).toMatchObject({ idempotencyKey: "inbound-invoice:batch_1" });
  });

  it("returned error without throw is a visible failure", async () => {
    mocks.send.mockResolvedValueOnce({
      data: null,
      error: { message: "bad recipient", name: "validation_error" },
    });
    const result = await sendInvoiceProcessedNotification("owner@venue.com", PROPS);
    expect(result).toMatchObject({ success: false, error: "bad recipient" });
  });

  it("missing id with no error is a failure, never success", async () => {
    mocks.send.mockResolvedValueOnce({ data: {}, error: null });
    const result = await sendInvoiceProcessedNotification("owner@venue.com", PROPS);
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/no message id/i);
    expect(result.id).toBeUndefined();
  });
});
