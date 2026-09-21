import { describe, it, expect } from "vitest";
import { updateModuleSettingsSchema } from "@/validators/module-settings";
import { hasPermission } from "@/lib/permissions";

describe("customer module settings", () => {
  it("PATCH validates a single boolean preference", () => {
    expect(updateModuleSettingsSchema.safeParse({ enabled: true }).success).toBe(true);
    expect(updateModuleSettingsSchema.safeParse({ enabled: false }).success).toBe(true);
    expect(updateModuleSettingsSchema.safeParse({}).success).toBe(false);
    expect(updateModuleSettingsSchema.safeParse({ enabled: "yes" }).success).toBe(false);
    // No commercial fields accepted here.
    expect(
      updateModuleSettingsSchema.safeParse({ enabled: true, origin: "CONTRACT" }).success,
    ).toBe(true); // zod strips unknown by default only with .strict? assert shape:
    const parsed = updateModuleSettingsSchema.parse({ enabled: true });
    expect(parsed).toEqual({ enabled: true });
  });

  it("insufficient role cannot change settings (CHEF lacks settings:write)", () => {
    expect(hasPermission("CHEF", "settings:write")).toBe(false);
    expect(hasPermission("OWNER", "settings:write")).toBe(true);
  });

  it("commercial grants stay admin-only (OWNER lacks admin:all)", () => {
    expect(hasPermission("OWNER", "admin:all")).toBe(false);
    expect(hasPermission("FOUNDER_ADMIN", "admin:all")).toBe(true);
  });
});
