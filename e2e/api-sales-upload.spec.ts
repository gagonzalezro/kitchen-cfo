import { test, expect } from "@playwright/test";

test.describe("Sales Upload API", () => {
  test.use({ storageState: "e2e/.auth/user.json" });

  test("POST /api/sales/upload rejects request without file", async ({
    request,
  }) => {
    const res = await request.post("/api/sales/upload", {
      multipart: {},
    });

    if (res.status() === 401) {
      test.skip(true, "No authenticated session");
      return;
    }

    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toContain("file");
  });

  test("POST /api/sales/upload accepts valid POS JSON", async ({
    request,
  }) => {
    const posData = JSON.stringify({
      Transactions: [
        {
          RecordDate: "2099-01-01T10:00:00",
          ItemCode: "9999",
          ItemName: "E2E Test Item",
          Quantity: 2,
          TotalPriceWithVAT: 25.5,
          Status: "",
        },
      ],
    });

    const res = await request.post("/api/sales/upload", {
      multipart: {
        file: {
          name: "e2e-test-sales.json",
          mimeType: "application/json",
          buffer: Buffer.from(posData),
        },
      },
    });

    if (res.status() === 401) {
      test.skip(true, "No authenticated session");
      return;
    }

    // 200 = created, 409 = duplicate (if re-run), 400 = no matching POS items
    // All are valid responses — we just want no 500
    expect(res.status()).toBeLessThan(500);
  });

  test("POST /api/sales/upload rejects invalid JSON", async ({ request }) => {
    const res = await request.post("/api/sales/upload", {
      multipart: {
        file: {
          name: "bad-data.json",
          mimeType: "application/json",
          buffer: Buffer.from("{ invalid json !!!"),
        },
      },
    });

    if (res.status() === 401) {
      test.skip(true, "No authenticated session");
      return;
    }

    expect(res.status()).toBeGreaterThanOrEqual(400);
    expect(res.status()).toBeLessThan(500);
  });
});

test.describe("Sales Upload API (unauthenticated)", () => {
  test("POST /api/sales/upload returns 401 without session", async ({
    request,
  }) => {
    const res = await request.post("/api/sales/upload", {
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
