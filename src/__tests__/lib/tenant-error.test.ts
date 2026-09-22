// src/__tests__/lib/tenant-error.test.ts
// Pins the error-class contract used by report/chef detail pages:
// auth failures (401/403) stay distinguishable from infrastructure
// failures (5xx) so pages never mask a broken DB as "not found".

import { describe, it, expect, vi } from "vitest";

// Next/Neon server imports cannot load under vitest — stub the server-only
// leaves (same pattern as delivery.pg.test.ts). TenantError/handleTenantError
// themselves are pure and need no cookies/Auth/prisma at import time.
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: { getSession: vi.fn() } }));

import { TenantError, handleTenantError } from "@/lib/tenant";

describe("TenantError", () => {
  it("defaults to 403", () => {
    const err = new TenantError("No access");
    expect(err.status).toBe(403);
    expect(err.name).toBe("TenantError");
  });

  it("preserves explicit 401 (not authenticated)", () => {
    expect(new TenantError("Not authenticated", 401).status).toBe(401);
  });

  it("preserves explicit 500 (infrastructure, e.g. no dev DB)", () => {
    expect(new TenantError("No restaurant in dev DB", 500).status).toBe(500);
  });
});

describe("handleTenantError", () => {
  it("maps 401 without converting to 404", async () => {
    const res = handleTenantError(new TenantError("Not authenticated", 401));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Not authenticated" });
  });

  it("maps 403 without converting to 404", async () => {
    const res = handleTenantError(new TenantError("Access denied", 403));
    expect(res.status).toBe(403);
  });

  it("maps infrastructure failure to 500, never 404", async () => {
    const res = handleTenantError(new TenantError("DB unreachable", 500));
    expect(res.status).toBe(500);
    expect(res.status).not.toBe(404);
  });

  it("maps unknown errors to 500", async () => {
    const res = handleTenantError(new Error("boom"));
    expect(res.status).toBe(500);
  });
});
