import { test, expect } from "@playwright/test";

test.describe("Reports API", () => {
  test.use({ storageState: "e2e/.auth/user.json" });

  test("GET /api/reports returns array of reports", async ({ request }) => {
    const res = await request.get("/api/reports");

    if (res.status() === 401) {
      test.skip(true, "No authenticated session");
      return;
    }

    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body)).toBe(true);
  });

  test("GET /api/reports/latest returns latest report or 404", async ({
    request,
  }) => {
    const res = await request.get("/api/reports/latest");

    if (res.status() === 401) {
      test.skip(true, "No authenticated session");
      return;
    }

    // 200 if a report exists, 404 if none yet
    expect([200, 404]).toContain(res.status());

    if (res.status() === 200) {
      const body = await res.json();
      expect(body.id).toBeTruthy();
      expect(body.weekStart).toBeTruthy();
      expect(body.status).toBeTruthy();
    }
  });

  test("POST /api/reports/generate rejects invalid date range", async ({
    request,
  }) => {
    const res = await request.post("/api/reports/generate", {
      data: {
        weekStart: "not-a-date",
        weekEnd: "also-bad",
      },
    });

    if (res.status() === 401) {
      test.skip(true, "No authenticated session");
      return;
    }

    expect(res.status()).toBe(400);
  });

  test("POST /api/reports/generate rejects future dates with no data", async ({
    request,
  }) => {
    const res = await request.post("/api/reports/generate", {
      data: {
        weekStart: "2099-01-01",
        weekEnd: "2099-01-07",
        sendEmail: false,
      },
    });

    if (res.status() === 401) {
      test.skip(true, "No authenticated session");
      return;
    }

    // 400 because no sales/purchase data exists for 2099
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toBeTruthy();
  });
});

test.describe("Reports API (unauthenticated)", () => {
  test("GET /api/reports returns 401 without session", async ({ request }) => {
    const res = await request.get("/api/reports");
    expect(res.status()).toBe(401);
  });

  test("POST /api/reports/generate returns 401 without session", async ({
    request,
  }) => {
    const res = await request.post("/api/reports/generate", {
      data: { weekStart: "2026-01-01", weekEnd: "2026-01-07" },
    });
    expect(res.status()).toBe(401);
  });
});
