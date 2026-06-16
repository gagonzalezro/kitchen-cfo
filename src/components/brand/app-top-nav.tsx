"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  ChevronDown,
  ClipboardList,
  Download,
  FileInput,
  Home,
  Lightbulb,
  Menu,
  PackageSearch,
  ReceiptText,
  Rocket,
  Search,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sprout,
  UploadCloud,
  Users,
} from "lucide-react";
import { ProfitLensLogo } from "@/components/brand/profitlens-logo";
import { RestaurantSwitcher } from "@/components/brand/restaurant-switcher";
import { useSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import type { AppNavItem } from "@/components/brand/nav-items";

type AppTopNavProps = {
  navItems: AppNavItem[];
  moreItems?: AppNavItem[];
  utilityAction?: React.ReactNode;
  trailingAction?: React.ReactNode;
  className?: string;
};

export function AppTopNav({
  navItems,
  moreItems,
  trailingAction,
  className,
}: AppTopNavProps) {
  const pathname = usePathname();
  const { data: sessionData } = useSession();
  const user = sessionData?.user;
  const initials = user?.name
    ? user.name
        .split(" ")
        .map((w: string) => w[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : null;

  const icons: Record<string, React.ElementType> = {
    "Bulk Upload": UploadCloud,
    Dashboard: Home,
    Exports: Download,
    "Get Started": Rocket,
    "Quick Start": Rocket,
    HQ: Building2,
    Import: FileInput,
    Intelligence: Lightbulb,
    Ingredients: Sprout,
    "Prep List": ClipboardList,
    "Prep Config": ClipboardList,
    Rules: ShieldCheck,
    Recipes: BookOpen,
    Sales: BarChart3,
    Purchases: ShoppingCart,
    Reports: ReceiptText,
    Settings,
    Suppliers: Users,
  };

  function renderNavItem(item: AppNavItem) {
    const prefixes = item.matchPrefixes ?? [item.href];
    const active = prefixes.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    );
    const Icon = icons[item.label] ?? PackageSearch;

    return (
      <DropdownMenuItem key={item.href} asChild>
        <Link
          href={item.href}
          className={cn(active && "bg-accent text-accent-foreground")}
        >
          <Icon />
          {item.label}
        </Link>
      </DropdownMenuItem>
    );
  }

  return (
    <header className={cn("sticky top-0 z-30 border-b border-border bg-white", className)}>
      <div className="flex h-16 items-center gap-2 px-3 md:h-20 md:gap-5 md:px-8">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon-lg" aria-label="Open navigation menu">
              <Menu />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64">
            <DropdownMenuLabel>Main</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              {navItems.map(renderNavItem)}
            </DropdownMenuGroup>
            {moreItems && moreItems.length > 0 ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>More</DropdownMenuLabel>
                <DropdownMenuGroup>
                  {moreItems.map(renderNavItem)}
                </DropdownMenuGroup>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>

        <Link href="/admin" className="hidden shrink-0 rounded-full focus-visible:outline-none sm:block">
          <ProfitLensLogo className="h-8" />
        </Link>

        <Separator orientation="vertical" className="hidden h-8 md:block" />

        <RestaurantSwitcher />

        <div className="mx-auto hidden h-11 w-full max-w-2xl items-center gap-3 rounded-lg border border-border bg-white px-4 text-sm text-muted-foreground lg:flex">
          <Search />
          <span className="flex-1">Search ingredients, recipes, reports...</span>
          <kbd className="rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground">⌘ K</kbd>
        </div>

        <div className="ml-auto flex items-center gap-2 md:gap-4">
          {trailingAction}
          <Button variant="ghost" size="icon" aria-label="Notifications" className="hidden sm:inline-flex">
            <Bell />
          </Button>
          <div className="flex items-center gap-3">
            {user?.image ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={user.image}
                alt={user.name ?? "User"}
                className="size-10 rounded-full border border-border object-cover"
              />
            ) : (
              <div className="flex size-10 items-center justify-center rounded-full bg-secondary text-sm font-bold text-secondary-foreground">
                {initials ?? "CM"}
              </div>
            )}
            <div className="hidden leading-tight md:block">
              <p className="text-sm font-semibold text-foreground">{user?.name ?? "Carlos M."}</p>
              <p className="text-xs text-muted-foreground">CFO</p>
            </div>
            <ChevronDown className="hidden text-muted-foreground md:block" />
          </div>
        </div>
      </div>
    </header>
  );
}
