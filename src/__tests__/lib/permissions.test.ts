// src/__tests__/lib/permissions.test.ts
// Unit tests for the role-permission matrix — pure TS, no I/O.

import { describe, it, expect } from "vitest";
import {
  hasPermission,
  permissionsForRole,
  type Role,
  type Permission,
} from "@/lib/permissions";

describe("hasPermission", () => {
  // ── FOUNDER_ADMIN ──────────────────────────────────────────────
  describe("FOUNDER_ADMIN", () => {
    const role: Role = "FOUNDER_ADMIN";

    it("has admin:all", () => {
      expect(hasPermission(role, "admin:all")).toBe(true);
    });

    it("can generate reports", () => {
      expect(hasPermission(role, "reports:generate")).toBe(true);
    });

    it("can send reports", () => {
      expect(hasPermission(role, "reports:send")).toBe(true);
    });

    it("can write purchases", () => {
      expect(hasPermission(role, "purchases:write")).toBe(true);
    });

    it("can write sales (Add data / intake)", () => {
      expect(hasPermission(role, "sales:write")).toBe(true);
    });

    it("can delete purchases", () => {
      expect(hasPermission(role, "purchases:delete")).toBe(true);
    });

    it("can write ingredients", () => {
      expect(hasPermission(role, "ingredients:write")).toBe(true);
    });

    it("can write settings", () => {
      expect(hasPermission(role, "settings:write")).toBe(true);
    });
  });

  // ── OWNER ──────────────────────────────────────────────────────
  describe("OWNER", () => {
    const role: Role = "OWNER";

    it("does NOT have admin:all", () => {
      expect(hasPermission(role, "admin:all")).toBe(false);
    });

    it("can generate reports", () => {
      expect(hasPermission(role, "reports:generate")).toBe(true);
    });

    it("can send reports", () => {
      expect(hasPermission(role, "reports:send")).toBe(true);
    });

    it("can write purchases", () => {
      expect(hasPermission(role, "purchases:write")).toBe(true);
    });

    it("can write sales (Add data / intake)", () => {
      expect(hasPermission(role, "sales:write")).toBe(true);
    });

    it("can delete purchases", () => {
      expect(hasPermission(role, "purchases:delete")).toBe(true);
    });

    it("can write settings", () => {
      expect(hasPermission(role, "settings:write")).toBe(true);
    });
  });

  // ── CHEF ───────────────────────────────────────────────────────
  describe("CHEF", () => {
    const role: Role = "CHEF";

    it("does NOT have admin:all", () => {
      expect(hasPermission(role, "admin:all")).toBe(false);
    });

    it("does NOT generate reports", () => {
      expect(hasPermission(role, "reports:generate")).toBe(false);
    });

    it("does NOT send reports", () => {
      expect(hasPermission(role, "reports:send")).toBe(false);
    });

    it("can view reports", () => {
      expect(hasPermission(role, "reports:view")).toBe(true);
    });

    it("can write purchases", () => {
      expect(hasPermission(role, "purchases:write")).toBe(true);
    });

    it("can write sales (Add data / intake)", () => {
      expect(hasPermission(role, "sales:write")).toBe(true);
    });

    it("does NOT delete purchases", () => {
      expect(hasPermission(role, "purchases:delete")).toBe(false);
    });

    it("does NOT write settings", () => {
      expect(hasPermission(role, "settings:write")).toBe(false);
    });

    it("can write recipes", () => {
      expect(hasPermission(role, "recipes:write")).toBe(true);
    });

    it("can read and write bookings", () => {
      expect(hasPermission(role, "bookings:read")).toBe(true);
      expect(hasPermission(role, "bookings:write")).toBe(true);
    });
  });

  // ── Edge cases ─────────────────────────────────────────────────
  describe("edge cases", () => {
    it("returns false for unknown role", () => {
      // @ts-expect-error intentional bad role
      expect(hasPermission("UNKNOWN_ROLE", "reports:generate")).toBe(false);
    });

    it("returns false for unknown permission", () => {
      // @ts-expect-error intentional bad permission
      expect(hasPermission("OWNER", "nonexistent:permission")).toBe(false);
    });
  });
});

describe("permissionsForRole", () => {
  it("returns non-empty array for FOUNDER_ADMIN", () => {
    expect(permissionsForRole("FOUNDER_ADMIN").length).toBeGreaterThan(5);
  });

  it("FOUNDER_ADMIN has more permissions than CHEF", () => {
    expect(permissionsForRole("FOUNDER_ADMIN").length).toBeGreaterThan(
      permissionsForRole("CHEF").length
    );
  });

  it("all CHEF permissions are a subset of OWNER permissions", () => {
    const ownerPerms = new Set<Permission>(permissionsForRole("OWNER"));
    for (const p of permissionsForRole("CHEF")) {
      expect(ownerPerms.has(p)).toBe(true);
    }
  });
});
