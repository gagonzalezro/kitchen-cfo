"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ProfitLensLogo } from "@/components/brand/profitlens-logo";
import { useSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import {
  NavigationMenu,
  NavigationMenuList,
  NavigationMenuItem,
  NavigationMenuLink,
} from "@/components/ui/navigation-menu";
import type { AppNavItem } from "@/components/brand/nav-items";

type AppTopNavProps = {
  navItems: AppNavItem[];
  utilityAction?: React.ReactNode;
  trailingAction?: React.ReactNode;
  className?: string;
};

export function AppTopNav({
  navItems,
  utilityAction,
  trailingAction,
  className,
}: AppTopNavProps) {
  const pathname = usePathname();
  const { data: sessionData } = useSession();
  const user = sessionData?.user;
  const initials = user?.name
    ? user.name
        .split(" ")
        .map((w) => w[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : null;

  return (
    <header
      className={cn(
        "sticky top-0 z-50 w-full border-b px-4 py-4 backdrop-blur-xl md:px-8",
        className
      )}
      style={{
        backgroundColor: "var(--brand-topbar-surface)",
        borderColor: "var(--brand-topbar-border)",
      }}
    >
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <Link
              href="/admin/ingredients"
              className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <ProfitLensLogo theme="dark" className="h-8" />
            </Link>

            <div className="hidden min-w-0 flex-col xl:flex">
              <span className="text-[0.68rem] font-medium uppercase tracking-[0.2em] text-white/56">
                Restaurant finance workspace
              </span>
              <span className="truncate text-sm font-medium tracking-[-0.01em] text-white/84">
                Premium operating system
              </span>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 sm:gap-3">
            {utilityAction}
            {trailingAction}
            {user?.image ? (
              <img
                src={user.image}
                alt={user.name ?? "User"}
                className="size-10 rounded-2xl border border-white/14 object-cover"
              />
            ) : (
              <div className="flex size-10 items-center justify-center rounded-2xl border border-white/14 bg-black/12 text-sm font-semibold tracking-[-0.01em] text-white">
                {initials ?? "?"}
              </div>
            )}
          </div>
        </div>

        {navItems.length ? (
          <div className="-mx-1 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <NavigationMenu viewport={false} className="max-w-none justify-start">
              <NavigationMenuList
                className="min-w-max justify-start gap-1.5 rounded-[1.45rem] border border-white/10 p-1.5 backdrop-blur-sm"
                style={{ backgroundColor: "var(--brand-topbar-panel)" }}
              >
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
                          "inline-flex h-11 items-center rounded-[1rem] px-4 text-sm font-medium tracking-[-0.01em] text-white/68 transition-[background-color,color,transform,box-shadow] duration-200 hover:-translate-y-px hover:bg-white/7 hover:text-white/94 focus:bg-white/10 focus:text-white",
                          "data-[active=true]:bg-white/13 data-[active=true]:text-white data-[active=true]:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                        )}
                      >
                        <Link href={item.href}>{item.label}</Link>
                      </NavigationMenuLink>
                    </NavigationMenuItem>
                  );
                })}
              </NavigationMenuList>
            </NavigationMenu>
          </div>
        ) : null}
      </div>
    </header>
  );
}
