import { test, expect } from "@playwright/test";

/**
 * Ingredients API CRUD — e2e tests.
 * Requires authenticated session via storageState.
 * If no auth, API returns 401 — tests verify that behavior too.
 */

test.describe("Ingredients API", () => {
  test.use({ storageState: "e2e/.auth/user.json" });

  test("GET /api/ingredients returns array", async ({ request }) => {
    const res = await request.get("/api/ingredients");

    if (res.status() === 401) {
      test.skip(true, "No authenticated session");
      return;
    }

    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body)).toBe(true);
  });

  test("POST /api/ingredients creates ingredient and GET returns it", async ({
    request,
  }) => {
    const name = `E2E Test Ingredient ${Date.now()}`;

    const createRes = await request.post("/api/ingredients", {
      data: {
        name,
        baseUnit: "KG",
        defaultYieldPct: 95,
        currentPriceAP: 12.5,
        isActive: true,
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

    // Verify it appears in the list
    const listRes = await request.get("/api/ingredients");
    expect(listRes.status()).toBe(200);
    const list = await listRes.json();
    const found = list.find((i: { id: string }) => i.id === created.id);
    expect(found).toBeTruthy();
    expect(found.name).toBe(name);
    expect(found.baseUnit).toBe("KG");

    // Cleanup: delete the test ingredient
    const delRes = await request.delete(`/api/ingredients/${created.id}`);
    expect(delRes.status()).toBeLessThan(500);
  });

  test("POST /api/ingredients rejects invalid data", async ({ request }) => {
    const res = await request.post("/api/ingredients", {
      data: {
        // Missing required name
        baseUnit: "INVALID_UNIT",
      },
    });

    if (res.status() === 401) {
      test.skip(true, "No authenticated session");
      return;
    }

    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toContain("Validation");
  });

  test("PUT /api/ingredients/:id updates ingredient", async ({ request }) => {
    const name = `E2E Update Test ${Date.now()}`;

    const createRes = await request.post("/api/ingredients", {
      data: { name, baseUnit: "L", defaultYieldPct: 100, currentPriceAP: 5 },
    });

    if (createRes.status() === 401) {
      test.skip(true, "No authenticated session");
      return;
    }

    const created = await createRes.json();

    const updatedName = `${name} Updated`;
    const updateRes = await request.put(`/api/ingredients/${created.id}`, {
      data: { name: updatedName },
    });

    expect(updateRes.status()).toBeLessThan(400);

    // Cleanup
    await request.delete(`/api/ingredients/${created.id}`);
  });
});

test.describe("Ingredients API (unauthenticated)", () => {
  test("GET /api/ingredients returns 401 without session", async ({
    request,
  }) => {
    const res = await request.get("/api/ingredients");
    expect(res.status()).toBe(401);
  });

  test("POST /api/ingredients returns 401 without session", async ({
    request,
  }) => {
    const res = await request.post("/api/ingredients", {
      data: { name: "Unauthorized", baseUnit: "KG" },
    });
    expect(res.status()).toBe(401);
  });
});
