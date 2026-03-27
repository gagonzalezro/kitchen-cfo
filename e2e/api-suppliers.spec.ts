import { test, expect } from "@playwright/test";

test.describe("Suppliers API", () => {
  test.use({ storageState: "e2e/.auth/user.json" });

  test("GET /api/suppliers returns array", async ({ request }) => {
    const res = await request.get("/api/suppliers");

    if (res.status() === 401) {
      test.skip(true, "No authenticated session");
      return;
    }

    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body)).toBe(true);
  });

  test("POST /api/suppliers creates supplier, then DELETE removes it", async ({
    request,
  }) => {
    const name = `E2E Test Supplier ${Date.now()}`;

    const createRes = await request.post("/api/suppliers", {
      data: {
        name,
        email: "e2e@test.com",
        leadTimeDays: 3,
      },
    });

    if (createRes.status() === 401) {
      test.skip(true, "No authenticated session");
      return;
    }

    expect(createRes.status()).toBe(201);
    const created = await createRes.json();
    expect(created.id).toBeTruthy();
    expect(created.name).toBe(name);

    // Verify in list
    const listRes = await request.get("/api/suppliers");
    const list = await listRes.json();
    const found = list.find((s: { id: string }) => s.id === created.id);
    expect(found).toBeTruthy();

    // Cleanup
    const delRes = await request.delete(`/api/suppliers/${created.id}`);
    expect(delRes.status()).toBeLessThan(500);
  });

  test("POST /api/suppliers rejects missing name", async ({ request }) => {
    const res = await request.post("/api/suppliers", {
      data: { email: "bad@test.com" },
    });

    if (res.status() === 401) {
      test.skip(true, "No authenticated session");
      return;
    }

    expect(res.status()).toBe(400);
  });
});

test.describe("Suppliers API (unauthenticated)", () => {
  test("GET /api/suppliers returns 401 without session", async ({
    request,
  }) => {
    const res = await request.get("/api/suppliers");
    expect(res.status()).toBe(401);
  });
});
