// Responsive + accessibility regression tests for the PL-UI-RESP-01 /
// PL-UI-A11Y-02 / PL-UI-A11Y-03 handoff (shell + shared components only).
//
// - Exactly one restaurant switcher rendered by the shared shell.
// - Focused skip link meets WCAG AA (>= 4.5:1), read from the real CSS.
// - Escape closes the mobile nav sheet and Quick switch, traps focus while
//   open, and restores focus to the trigger.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import fs from "node:fs";
import path from "node:path";
import * as authClient from "@/lib/auth-client";
import { PaletteProvider } from "@/components/brand/palette-provider";
import { ResponsiveShell } from "@/components/brand/responsive-shell";
import { AdminCommandPalette } from "@/components/admin/app-command-palette";
import { APP_NAV_ITEMS } from "@/components/brand/nav-items";

// cmdk requires ResizeObserver, which jsdom does not provide.
if (typeof global.ResizeObserver === "undefined") {
  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof global.ResizeObserver;
}

// cmdk calls scrollIntoView on the active item; jsdom lacks it.
if (typeof Element !== "undefined" && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}

function renderShell(children: ReactNode) {
  return render(<PaletteProvider>{children}</PaletteProvider>);
}

const originalFetch = global.fetch;

function fullAccess() {
  const decision = {
    canReadHistory: true,
    canWrite: true,
    canRunAutomation: false,
    canExport: true,
    canCreateReservation: false,
    reasons: [],
  };
  return {
    FINANCIAL_CORE: { ...decision, moduleId: "FINANCIAL_CORE" },
    BOOKINGS: { ...decision, moduleId: "BOOKINGS" },
    PREP: { ...decision, moduleId: "PREP" },
    INTELLIGENCE: { ...decision, moduleId: "INTELLIGENCE" },
  };
}

function mockShellFetch() {
  global.fetch = vi.fn().mockImplementation((url: unknown) => {
    if (String(url).includes("/api/admin/modules/access")) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ access: fullAccess() }),
      });
    }
    if (String(url).includes("/api/user/restaurants")) {
      return Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            restaurants: [
              {
                id: "r1",
                name: "Fonda Mexican",
                concept: null,
                parentId: null,
                role: "OWNER",
                isActive: true,
              },
            ],
            activeRestaurantId: "r1",
          }),
      });
    }
    return Promise.reject(new Error(`unexpected fetch: ${String(url)}`));
  }) as unknown as typeof fetch;
}

function mockSession() {
  vi.spyOn(authClient, "useSession").mockReturnValue({
    data: { user: { id: "u1", restaurantId: "r1" } },
    isPending: false,
    error: null,
  } as never);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function luminance([r, g, b]: [number, number, number]) {
  const f = (v: number) => {
    const n = v / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrastRatio(fg: string, bg: string) {
  const a = luminance(hexToRgb(fg));
  const b = luminance(hexToRgb(bg));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function skipLinkColors() {
  const css = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/globals.css"),
    "utf8",
  );
  const base = css.match(/\.skip-link\s*\{([^}]*)\}/)?.[1] ?? "";
  const focus = css.match(/\.skip-link:focus\s*\{([^}]*)\}/)?.[1] ?? "";
  const pick = (block: string, prop: string) =>
    block
      .match(new RegExp(`${prop}\\s*:\\s*([^;!]+)`, "i"))?.[1]
      ?.trim();
  // Focused state wins when it redefines a color, otherwise base applies.
  const color = pick(focus, "color") ?? pick(base, "color");
  const background =
    pick(focus, "background-color") ?? pick(base, "background-color");
  return { color, background };
}

describe("responsive shell accessibility handoff", () => {
  beforeEach(() => {
    mockShellFetch();
    mockSession();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("renders exactly one restaurant switcher in the shared header", async () => {
    renderShell(
      <ResponsiveShell>
        <div>page content</div>
      </ResponsiveShell>,
    );
    await screen.findByTestId("restaurant-switcher");
    expect(screen.getAllByTestId("restaurant-switcher")).toHaveLength(1);
  });

  it("focused skip link meets WCAG AA contrast (>= 4.5:1)", () => {
    const { color, background } = skipLinkColors();
    expect(color).toMatch(/^#[0-9a-f]{3,6}$/i);
    expect(background).toMatch(/^#[0-9a-f]{3,6}$/i);
    expect(contrastRatio(color!, background!)).toBeGreaterThanOrEqual(4.5);
  });

  it("Quick switch traps focus and Escape restores focus to its trigger", async () => {
    const user = userEvent.setup();
    render(<AdminCommandPalette navItems={APP_NAV_ITEMS} />);
    const trigger = screen.getByRole("button", { name: "Open quick switch" });

    await user.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "Quick switch" });
    expect(dialog.contains(document.activeElement)).toBe(true);

    const focusables = dialog.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    for (let i = 0; i < focusables.length + 2; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }

    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Quick switch" })).toBeNull(),
    );
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("mobile navigation traps focus and Escape restores focus to its trigger", async () => {
    const user = userEvent.setup();
    renderShell(
      <ResponsiveShell>
        <div>page content</div>
      </ResponsiveShell>,
    );
    await screen.findByTestId("restaurant-switcher");
    const trigger = screen.getByRole("button", {
      name: "Open navigation menu",
    });

    await user.click(trigger);
    const dialog = await screen.findByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);

    const focusables = dialog.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    for (let i = 0; i < focusables.length + 2; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /navigation menu/i }),
      ).toHaveFocus(),
    );
  });
});
