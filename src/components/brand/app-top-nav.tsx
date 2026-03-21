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
import { Separator } from "@/components/ui/separator";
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
        "sticky top-0 z-50 w-full border-b px-4 backdrop-blur-xl md:px-8",
        className
      )}
      style={{
        backgroundColor: "var(--brand-topbar-surface)",
        borderColor: "var(--brand-topbar-border)",
      }}
    >
      <div className="mx-auto flex w-full max-w-7xl items-center gap-6 py-3">
        {/* Logo */}
        <Link
          href="/admin/ingredients"
          className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          <ProfitLensLogo theme="dark" className="h-7" />
        </Link>

        <Separator
          orientation="vertical"
          className="h-5! bg-white/12"
        />

        {/* Nav items — inline, single row */}
        {navItems.length > 0 && (
          <div className="flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <NavigationMenu viewport={false} className="max-w-none justify-start">
              <NavigationMenuList className="min-w-max justify-start gap-0.5">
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
                          "inline-flex h-8 items-center rounded-md px-3 text-[0.8125rem] font-medium text-white/60 transition-all duration-150",
                          "hover:bg-white/8 hover:text-white/90",
                          "data-[active=true]:bg-white/12 data-[active=true]:text-white data-[active=true]:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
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
        )}

        {/* Right side: utility actions + avatar */}
        <div className="flex shrink-0 items-center gap-2">
          {utilityAction}
          {trailingAction}
          {user?.image ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={user.image}
              alt={user.name ?? "User"}
              className="size-8 rounded-full border border-white/14 object-cover"
            />
          ) : (
            <div className="flex size-8 items-center justify-center rounded-full border border-white/14 bg-white/8 text-xs font-semibold text-white">
              {initials ?? "?"}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
