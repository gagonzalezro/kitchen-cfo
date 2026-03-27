"use client";

import { AdminCommandPalette } from "@/components/admin/app-command-palette";
import { AppTopNav } from "@/components/brand/app-top-nav";
import { APP_NAV_ITEMS } from "@/components/brand/nav-items";
import { PaletteSelector } from "@/components/brand/palette-selector";
import { RestaurantSwitcher } from "@/components/brand/restaurant-switcher";
import { LogoutButton } from "@/components/admin/logout-button";
import { Toaster } from "@/components/ui/sonner";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background">
      <AppTopNav
        navItems={APP_NAV_ITEMS}
        utilityAction={
          <div className="flex items-center gap-2">
            <RestaurantSwitcher />
            <PaletteSelector />
            <AdminCommandPalette navItems={APP_NAV_ITEMS} />
          </div>
        }
        trailingAction={<LogoutButton />}
      />

      <main className="container mx-auto max-w-7xl px-4 py-5 md:px-8 md:py-6">
        <div className="flex flex-col gap-6">{children}</div>
      </main>

      <Toaster />
    </div>
  );
}
