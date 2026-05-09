"use client";

import { AdminCommandPalette } from "@/components/admin/app-command-palette";
import { PaletteSelector } from "@/components/brand/palette-selector";
import { RestaurantSwitcher } from "@/components/brand/restaurant-switcher";
import { LogoutButton } from "@/components/admin/logout-button";
import type { AppNavItem } from "@/components/brand/nav-items";

type AppTopNavActionsProps = {
  navItems: AppNavItem[];
  moreItems?: AppNavItem[];
};

export function AppTopNavActions({ navItems, moreItems }: AppTopNavActionsProps) {
  const allNavItems = [...navItems, ...(moreItems ?? [])];

  return (
    <>
      <div className="flex items-center gap-2">
        <RestaurantSwitcher />
        <PaletteSelector />
        <AdminCommandPalette navItems={allNavItems} />
      </div>
      <LogoutButton />
    </>
  );
}
