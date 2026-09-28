import { describe, expect, it, vi, beforeEach } from "vitest";

const mockPrisma = vi.hoisted(() => ({
  restaurant: {
    findFirst: vi.fn(),
  },
  purchaseBatch: {
    findUnique: vi.fn(),
    create: vi.fn(),
  },
  supplier: {
    create: vi.fn(),
  },
  ingredient: {
    update: vi.fn(),
  },
  inboundEvent: {
    findUnique: vi.fn(),
    upsert: vi.fn(),
    update: vi.fn(),
  },
  $transaction: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: mockPrisma,
}));

import {
  extractRestaurantIdFromInboundEmail,
  getRestaurantInboundEmail,
} from "@/lib/inbound-address";
import {
  extractCleanEmail,
  resolveInboundRestaurant,
  processInboundInvoiceEmail,
} from "@/services/inbound/invoice-inbound-service";
import * as scanModule from "@/services/llm/purchase-invoice-scan";
import * as uploadModule from "@/application/usecases/purchases/prepare-purchase-upload";
import * as emailModule from "@/services/email/sendInvoiceNotification";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/webhooks/resend/inbound/route";

describe("inbound-address utilities", () => {
  it("extracts restaurant id from invoices+<id>@ address", () => {
    expect(
      extractRestaurantIdFromInboundEmail("invoices+clrestaurant123@inbound.profitlens.app"),
    ).toBe("clrestaurant123");
  });

  it("extracts restaurant id from invoices-<id>@ address", () => {
    expect(
      extractRestaurantIdFromInboundEmail("invoices-bondi-cafe@inbound.profitlens.app"),
    ).toBe("bondi-cafe");
  });

  it("extracts venue slug from <slug>@inbound.profitlens.app", () => {
    expect(
      extractRestaurantIdFromInboundEmail("fonda-richmond@inbound.profitlens.app"),
    ).toBe("fonda-richmond");
  });

  it("returns null for non-inbound email addresses", () => {
    expect(extractRestaurantIdFromInboundEmail("john@example.com")).toBeNull();
    expect(extractRestaurantIdFromInboundEmail("invoices@profitlens.app")).toBeNull();
    expect(extractRestaurantIdFromInboundEmail("")).toBeNull();
  });

  it("formats restaurant inbound email correctly", () => {
    expect(getRestaurantInboundEmail("rest_123")).toBe(
      "invoices+rest_123@inbound.profitlens.app",
    );
  });
});

describe("extractCleanEmail", () => {
  it("extracts email from name and angle brackets", () => {
    expect(extractCleanEmail("Gus Gonzalez <gus@fonda.com.au>")).toBe("gus@fonda.com.au");
  });

  it("trims and lowercases plain email addresses", () => {
    expect(extractCleanEmail("  OWNER@VENUE.COM  ")).toBe("owner@venue.com");
  });

  it("handles empty strings", () => {
    expect(extractCleanEmail("")).toBe("");
  });
});

describe("resolveInboundRestaurant", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resolves restaurant from recipient with plus addressing", async () => {
    const mockRestaurant = {
      id: "rest_abc",
      name: "Bondi Beach Cafe",
      ownerEmail: "owner@bondi.com",
      chefEmail: "chef@bondi.com",
      parentId: null,
      scanProvider: "anthropic",
      ollamaVisionModel: null,
      ollamaBaseUrl: null,
    };

    mockPrisma.restaurant.findFirst.mockResolvedValueOnce(mockRestaurant);

    const result = await resolveInboundRestaurant({
      to: ["invoices+rest_abc@inbound.profitlens.app"],
      from: "supplier@bidfood.com.au",
    });

    expect(result).toEqual(mockRestaurant);
    expect(mockPrisma.restaurant.findFirst).toHaveBeenCalledWith({
      where: {
        OR: [
          { id: "rest_abc" },
          { name: { equals: "rest_abc", mode: "insensitive" } },
          { name: { equals: "rest abc", mode: "insensitive" } },
        ],
      },
      select: expect.any(Object),
    });
  });

  it("falls back to sender email when recipient is generic", async () => {
    const mockRestaurant = {
      id: "rest_xyz",
      name: "Richmond Diner",
      ownerEmail: "owner@richmond.com",
      chefEmail: null,
      parentId: null,
      scanProvider: null,
      ollamaVisionModel: null,
      ollamaBaseUrl: null,
    };

    mockPrisma.restaurant.findFirst.mockResolvedValueOnce(mockRestaurant);

    const result = await resolveInboundRestaurant({
      to: ["invoices@profitlens.app"],
      from: "Owner Name <owner@richmond.com>",
    });

    expect(result).toEqual(mockRestaurant);
    expect(mockPrisma.restaurant.findFirst).toHaveBeenCalledWith({
      where: {
        OR: [
          { ownerEmail: { equals: "owner@richmond.com", mode: "insensitive" } },
          { chefEmail: { equals: "owner@richmond.com", mode: "insensitive" } },
        ],
      },
      select: expect.any(Object),
    });
  });

  it("returns null when neither recipient nor sender matches", async () => {
    mockPrisma.restaurant.findFirst.mockResolvedValueOnce(null);

    const result = await resolveInboundRestaurant({
      to: ["unknown@random.com"],
      from: "stranger@unknown.com",
    });

    expect(result).toBeNull();
  });
});

describe("processInboundInvoiceEmail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns unmatched_restaurant if restaurant cannot be identified", async () => {
    mockPrisma.restaurant.findFirst.mockResolvedValueOnce(null);

    const result = await processInboundInvoiceEmail({
      from: "stranger@unknown.com",
      to: ["invoices@profitlens.app"],
    });

    expect(result.status).toBe("unmatched_restaurant");
  });

  it("returns no_supported_attachments when email has no invoice files", async () => {
    const mockRestaurant = {
      id: "rest_1",
      name: "Test Venue",
      ownerEmail: "test@venue.com",
      chefEmail: null,
      parentId: null,
      scanProvider: null,
      ollamaVisionModel: null,
      ollamaBaseUrl: null,
    };
    mockPrisma.restaurant.findFirst.mockResolvedValueOnce(mockRestaurant);

    const result = await processInboundInvoiceEmail({
      from: "test@venue.com",
      to: ["invoices+rest_1@inbound.profitlens.app"],
      attachments: [
        { filename: "notes.txt", contentType: "text/plain" },
      ],
    });

    expect(result.status).toBe("no_supported_attachments");
    expect(result.restaurantId).toBe("rest_1");
  });

  it("detects duplicate invoice based on file hash", async () => {
    const mockRestaurant = {
      id: "rest_1",
      name: "Test Venue",
      ownerEmail: "test@venue.com",
      chefEmail: null,
      parentId: null,
      scanProvider: null,
      ollamaVisionModel: null,
      ollamaBaseUrl: null,
    };
    mockPrisma.restaurant.findFirst.mockResolvedValueOnce(mockRestaurant);

    // Mock existing batch with same hash
    mockPrisma.purchaseBatch.findUnique.mockResolvedValueOnce({
      id: "batch_existing_123",
      importedAt: new Date("2026-06-15T10:00:00Z"),
    });

    const dummyBuffer = Buffer.from("Invoice test content");

    const result = await processInboundInvoiceEmail({
      from: "test@venue.com",
      to: ["invoices+rest_1@inbound.profitlens.app"],
      attachments: [
        {
          filename: "invoice.pdf",
          contentType: "application/pdf",
          content: dummyBuffer,
        },
      ],
    });

    expect(result.status).toBe("duplicate");
    expect(result.batchId).toBe("batch_existing_123");
  });

  it("successfully processes an invoice, saves batch, and sends notification", async () => {
    const mockRestaurant = {
      id: "rest_1",
      name: "Test Venue",
      ownerEmail: "owner@venue.com.au",
      chefEmail: null,
      parentId: null,
      scanProvider: "anthropic",
      ollamaVisionModel: null,
      ollamaBaseUrl: null,
    };
    mockPrisma.restaurant.findFirst.mockResolvedValueOnce(mockRestaurant);
    mockPrisma.purchaseBatch.findUnique.mockResolvedValueOnce(null);

    // Mock scan extraction
    vi.spyOn(scanModule, "createPurchaseInvoiceScanImages").mockResolvedValue([
      { base64Data: "test", mediaType: "image/png" },
    ]);
    vi.spyOn(scanModule, "extractPurchaseInvoice").mockResolvedValue({
      extracted: {
        Doc: { VendorName: "Bidfood", Number: "INV-999", Date: "15/06/2026" },
        Items: [
          {
            Name: "Chicken Breast",
            Quantity: 10,
            ReceiveQuantity: 10,
            Price: 12.5,
            Total: 125,
            ItemMeasureTypeName: "Kg",
            ConversionRatioByReceiveType: null,
            ReceiveTypeSelectedID: null,
          },
        ],
      },
      provider: "anthropic",
      usage: { inputTokens: 100, outputTokens: 150 },
    });

    // Mock preparePurchaseUpload
    const { Decimal } = await import("decimal.js");
    vi.spyOn(uploadModule, "preparePurchaseUpload").mockResolvedValue({
      fileHash: "hash123",
      duplicateBatch: null,
      invoiceDate: "2026-06-15",
      invoiceRef: "INV-999",
      vendorName: "Bidfood",
      supplier: { id: "supp_1", exists: true },
      totalItems: 1,
      matchedLines: [
        {
          ingredientId: "ing_chicken",
          quantityAP: new Decimal(10),
          unit: "KG",
          totalCost: new Decimal(125),
          invoiceUnit: "KG",
          invoiceUnitCost: new Decimal(12.5),
          baseQuantity: new Decimal(10),
          baseUnitCost: new Decimal(12.5),
          rawInvoiceName: "Chicken Breast",
          cleanedInvoiceName: "Chicken Breast",
          matchMethod: "exact",
          matchScore: 100,
          matchConfidence: "HIGH",
          secondBestScore: 0,
        },
      ],
      unmatchedItems: [],
      matchSummary: { high: 1, medium: 0, ambiguous: 0, unmatched: 0 },
    });

    // Mock transaction
    const mockCreatedBatch = { id: "batch_new_456" };
    mockPrisma.$transaction.mockImplementation(
      async (callback: (tx: { purchaseBatch: { create: () => Promise<{ id: string }> }; ingredient: { update: () => Promise<object> } }) => Promise<unknown>) => {
        const tx = {
          purchaseBatch: {
            create: vi.fn().mockResolvedValue(mockCreatedBatch),
          },
          ingredient: {
            update: vi.fn().mockResolvedValue({}),
          },
        };
        return callback(tx);
      },
    );

    // Mock notification
    const notifySpy = vi
      .spyOn(emailModule, "sendInvoiceProcessedNotification")
      .mockResolvedValue({ success: true, id: "msg_123" });

    const dummyBuffer = Buffer.from("Valid invoice PDF mock");

    const result = await processInboundInvoiceEmail({
      from: "owner@venue.com.au",
      to: ["invoices+rest_1@inbound.profitlens.app"],
      attachments: [
        {
          filename: "bidfood_june.pdf",
          contentType: "application/pdf",
          content: dummyBuffer,
        },
      ],
    });

    expect(result.status).toBe("success");
    expect(result.batchId).toBe("batch_new_456");
    expect(result.supplierName).toBe("Bidfood");
    expect(result.totalCostAud).toBe(125);
    expect(result.matchedCount).toBe(1);
    expect(notifySpy).toHaveBeenCalledWith(
      "owner@venue.com.au",
      expect.objectContaining({
        restaurantName: "Test Venue",
        supplierName: "Bidfood",
        batchId: "batch_new_456",
        totalCostAud: 125,
      }),
      // P03: one stable idempotency key per persisted batch.
      { idempotencyKey: "inbound-invoice:batch_new_456" },
    );
  });

  it("P03: concurrent duplicate batch insert (P2002) reports duplicate without notifying", async () => {
    const { Prisma } = await import("@prisma/client");
    mockPrisma.restaurant.findFirst.mockResolvedValueOnce({
      id: "rest_1",
      name: "Test Venue",
      ownerEmail: "owner@venue.com.au",
      chefEmail: null,
      parentId: null,
      scanProvider: "anthropic",
      ollamaVisionModel: null,
      ollamaBaseUrl: null,
    });
    mockPrisma.purchaseBatch.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "batch_winner",
        importedAt: new Date("2026-09-01T00:00:00Z"),
      });
    vi.spyOn(scanModule, "createPurchaseInvoiceScanImages").mockResolvedValueOnce([
      { base64Data: "aGVsbG8=", mediaType: "image/png" },
    ]);
    vi.spyOn(scanModule, "extractPurchaseInvoice").mockResolvedValueOnce({
      provider: "anthropic",
      usage: null,
      extracted: {
        Doc: { VendorName: "Bidfood", Number: "INV-1", Date: "01/09/2026" },
        Items: [],
      },
    });
    const { Decimal } = await import("decimal.js");
    vi.spyOn(uploadModule, "preparePurchaseUpload").mockResolvedValueOnce({
      supplier: { id: "sup_1" },
      vendorName: "Bidfood",
      invoiceDate: "2026-09-01",
      invoiceRef: "INV-1",
      matchedLines: [
        {
          ingredientId: "ing_1",
          quantityAP: new Decimal(1),
          unit: "KG",
          totalCost: new Decimal(10),
          invoiceUnit: "KG",
          invoiceUnitCost: new Decimal(10),
          baseQuantity: new Decimal(1),
          baseUnitCost: new Decimal(10),
          rawInvoiceName: "Flour",
          cleanedInvoiceName: "Flour",
          matchMethod: "exact",
          matchScore: 100,
          matchConfidence: "HIGH",
          secondBestScore: 0,
        },
      ],
      unmatchedItems: [],
      matchSummary: { high: 1, medium: 0, ambiguous: 0, unmatched: 0 },
    });
    mockPrisma.$transaction.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
        code: "P2002",
        clientVersion: "6.19.3",
      }),
    );
    const notifySpy = vi
      .spyOn(emailModule, "sendInvoiceProcessedNotification")
      .mockResolvedValue({ success: true, id: "msg_123" });

    const result = await processInboundInvoiceEmail({
      from: "owner@venue.com.au",
      to: ["invoices+rest_1@inbound.profitlens.app"],
      attachments: [
        {
          filename: "bidfood_dup.pdf",
          contentType: "application/pdf",
          content: Buffer.from("same bytes as winner"),
        },
      ],
    });

    expect(result.status).toBe("duplicate");
    expect(result.batchId).toBe("batch_winner");
    expect(notifySpy).not.toHaveBeenCalled();
  });
});

describe("POST /api/webhooks/resend/inbound", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.RESEND_WEBHOOK_SECRET;
  });

  it("returns 400 when from or to is missing", async () => {
    const req = new NextRequest("http://localhost/api/webhooks/resend/inbound", {
      method: "POST",
      body: JSON.stringify({ subject: "No sender" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain("Missing required from or to fields");
  });

  it("handles Resend email.received payload format", async () => {
    mockPrisma.restaurant.findFirst.mockResolvedValueOnce(null);

    const req = new NextRequest("http://localhost/api/webhooks/resend/inbound", {
      method: "POST",
      body: JSON.stringify({
        type: "email.received",
        data: {
          email_id: "email_123",
          from: "supplier@bidfood.com.au",
          to: ["invoices+unknown@inbound.profitlens.app"],
          subject: "Tax Invoice INV-100",
          attachments: [],
        },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("unmatched_restaurant");
  });

  it("rejects request when RESEND_WEBHOOK_SECRET is set but signature headers are missing", async () => {
    process.env.RESEND_WEBHOOK_SECRET = "whsec_test123";

    const req = new NextRequest("http://localhost/api/webhooks/resend/inbound", {
      method: "POST",
      body: JSON.stringify({ from: "a@b.com", to: ["c@d.com"] }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toContain("Missing required signature headers");
  });

  it("P03: fails closed in production when the webhook secret is missing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      const req = new NextRequest("http://localhost/api/webhooks/resend/inbound", {
        method: "POST",
        body: JSON.stringify({ from: "a@b.com", to: ["c@d.com"] }),
      });
      const res = await POST(req);
      expect(res.status).toBe(500);
      expect(mockPrisma.inboundEvent.findUnique).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("P03: replayed event returns the stored outcome without reprocessing", async () => {
    mockPrisma.inboundEvent.findUnique.mockResolvedValueOnce({
      status: "PROCESSED",
      resultSummary: { status: "duplicate", message: "All invoices were already uploaded." },
    });

    const req = new NextRequest("http://localhost/api/webhooks/resend/inbound", {
      method: "POST",
      body: JSON.stringify({
        type: "email.received",
        data: {
          email_id: "email_replay_1",
          from: "supplier@bidfood.com.au",
          to: ["invoices+rest_1@inbound.profitlens.app"],
          subject: "Tax Invoice INV-100",
          attachments: [],
        },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "duplicate", deduped: true });
    expect(mockPrisma.inboundEvent.upsert).not.toHaveBeenCalled();
    // No reprocessing: the service's first DB touch would be restaurant lookup.
    expect(mockPrisma.restaurant.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.purchaseBatch.findUnique).not.toHaveBeenCalled();
  });

  it("P03: transient processing failure returns 503 with durable pending state", async () => {
    mockPrisma.inboundEvent.findUnique.mockResolvedValueOnce(null);
    mockPrisma.inboundEvent.upsert.mockResolvedValueOnce({ id: "evt-1" });
    mockPrisma.inboundEvent.update.mockResolvedValueOnce({ id: "evt-1" });
    mockPrisma.restaurant.findFirst.mockRejectedValueOnce(new Error("DB down"));

    const req = new NextRequest("http://localhost/api/webhooks/resend/inbound", {
      method: "POST",
      body: JSON.stringify({
        type: "email.received",
        data: {
          email_id: "email_transient_1",
          from: "supplier@bidfood.com.au",
          to: ["invoices+rest_1@inbound.profitlens.app"],
          subject: "Tax Invoice INV-101",
          attachments: [],
        },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.retryable).toBe(true);
    expect(mockPrisma.inboundEvent.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { eventId: "email:email_transient_1" } }),
    );
  });

  it("P03: unmatched restaurant stays a durable 200 outcome, not a retry", async () => {
    mockPrisma.inboundEvent.findUnique.mockResolvedValueOnce(null);
    mockPrisma.inboundEvent.upsert.mockResolvedValueOnce({ id: "evt-2" });
    mockPrisma.inboundEvent.update.mockResolvedValueOnce({ id: "evt-2" });
    mockPrisma.restaurant.findFirst.mockResolvedValueOnce(null);

    const req = new NextRequest("http://localhost/api/webhooks/resend/inbound", {
      method: "POST",
      body: JSON.stringify({
        type: "email.received",
        data: {
          email_id: "email_unknown_venue",
          from: "stranger@unknown.com",
          to: ["invoices+unknown@inbound.profitlens.app"],
          subject: "Hello",
          attachments: [],
        },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "unmatched_restaurant" });
  });
});

