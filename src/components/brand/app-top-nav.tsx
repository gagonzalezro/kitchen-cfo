"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ProfitLensLogo } from "@/components/brand/profitlens-logo";
import { cn } from "@/lib/utils";
import {
  NavigationMenu,
  NavigationMenuList,
  NavigationMenuItem,
  NavigationMenuLink,
} from "@/components/ui/navigation-menu";

type AppNavItem = {
  href: string;
  label: string;
  matchPrefixes?: string[];
};

type AppTopNavProps = {
  navItems: AppNavItem[];
  trailingAction?: React.ReactNode;
  className?: string;
};

export function AppTopNav({ navItems, trailingAction, className }: AppTopNavProps) {
  const pathname = usePathname();

  return (
    <header
      className={cn(
        "sticky top-0 z-50 flex h-14 w-full items-center border-b border-white/[0.07] bg-[#080f1e] px-4 backdrop-blur-sm md:px-8",
        className
      )}
    >
      <div className="mx-auto flex w-full max-w-7xl items-center gap-6">
        <Link
          href="/admin/ingredients"
          className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          <ProfitLensLogo theme="dark" className="h-7" />
        </Link>

        <NavigationMenu
          viewport={false}
          className="max-w-none flex-1 justify-start"
        >
          <NavigationMenuList className="justify-start gap-0.5">
            {navItems.map((item) => {
              const prefixes = item.matchPrefixes ?? [item.href];
              const active = prefixes.some(
                (prefix) =>
                  pathname === prefix || pathname.startsWith(`${prefix}/`)
              );

              return (
                <NavigationMenuItem key={item.href}>
                  <NavigationMenuLink
                    asChild
                    active={active}
                    className={cn(
                      "inline-flex h-8 items-center rounded-md px-3 text-sm font-medium text-white/55 transition-colors hover:bg-white/8 hover:text-white focus:bg-white/8 focus:text-white",
                      "data-[active=true]:bg-primary/12 data-[active=true]:text-primary data-[active=true]:hover:bg-primary/18",
                      "flex-col gap-1" // reset NavigationMenuLink defaults
                    )}
                  >
                    <Link href={item.href}>{item.label}</Link>
                  </NavigationMenuLink>
                </NavigationMenuItem>
              );
            })}
          </NavigationMenuList>
        </NavigationMenu>

        <div className="flex shrink-0 items-center gap-3">
          {trailingAction}
          <div className="flex size-8 items-center justify-center rounded-full border border-white/25 bg-white/10 text-xs font-semibold text-white">
            GA
          </div>
        </div>
      </div>
    </header>
  );
}
