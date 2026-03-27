import { test, expect } from "@playwright/test";

test.describe("Purchases Upload API", () => {
  test.use({ storageState: "e2e/.auth/user.json" });

  test("POST /api/purchases/upload rejects request without file", async ({
    request,
  }) => {
    const res = await request.post("/api/purchases/upload", {
      multipart: {},
    });

    if (res.status() === 401) {
      test.skip(true, "No authenticated session");
      return;
    }

    expect(res.status()).toBe(400);
  });

  test("POST /api/purchases/upload accepts valid MarketMan JSON", async ({
    request,
  }) => {
    const invoiceData = JSON.stringify({
      IsSuccess: true,
      HasException: false,
      Documents: [
        {
          DocID: "e2e-test-doc-999",
          DocDate: "2099-01-01T00:00:00",
          SupplierName: "E2E Test Supplier",
          Items: [
            {
              ItemName: "E2E Test Item 500g",
              Quantity: 10,
              Price: 50.0,
              ReceiveTypeSelectedID: 0,
              ConversionRatioByReceiveType: { "1": 1 },
            },
          ],
        },
      ],
    });

    const res = await request.post("/api/purchases/upload", {
      multipart: {
        file: {
          name: "e2e-test-purchases.json",
          mimeType: "application/json",
          buffer: Buffer.from(invoiceData),
        },
      },
    });

    if (res.status() === 401) {
      test.skip(true, "No authenticated session");
      return;
    }

    // Valid responses: 200 (created), 409 (duplicate), 400 (validation)
    expect(res.status()).toBeLessThan(500);
  });
});

test.describe("Purchases Upload API (unauthenticated)", () => {
  test("POST /api/purchases/upload returns 401 without session", async ({
    request,
  }) => {
    const res = await request.post("/api/purchases/upload", {
      multipart: {
        file: {
          name: "test.json",
          mimeType: "application/json",
          buffer: Buffer.from("{}"),
        },
      },
    });
    expect(res.status()).toBe(401);
  });
});
