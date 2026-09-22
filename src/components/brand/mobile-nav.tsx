"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  X,
  ChevronRight,
  BarChart3,
  BookOpen,
  Building2,
  ClipboardList,
  Download,
  FileInput,
  Home,
  Lightbulb,
  PackageSearch,
  ReceiptText,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sprout,
  UploadCloud,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { AppNavItem } from "@/components/brand/nav-items";
import { APP_NAV_ITEMS, APP_NAV_MORE_ITEMS } from "@/components/brand/nav-items";

const ICONS: Record<string, React.ElementType> = {
  "Bulk Upload": UploadCloud,
  Dashboard: Home,
  Exports: Download,
  "Get Started": PackageSearch,
  "Quick Start": PackageSearch,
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

function getNavGroups(
  navItems: AppNavItem[],
  moreItems: AppNavItem[],
  pathname: string,
  moduleAccess: Record<string, boolean>,
) {
  const groups = [];

  const financeItems = navItems
    .filter((item) => item.href.startsWith("/admin"))
    .filter((item) => {
      if (item.href === "/admin/intelligence") return moduleAccess.INTELLIGENCE;
      if (item.href === "/admin/ingredients") return moduleAccess.FINANCIAL_CORE;
      if (item.href === "/admin/recipes") return moduleAccess.FINANCIAL_CORE;
      if (item.href === "/admin/sales") return moduleAccess.FINANCIAL_CORE;
      if (item.href === "/admin/purchases") return moduleAccess.FINANCIAL_CORE;
      if (item.href === "/admin/reports") return moduleAccess.FINANCIAL_CORE;
      return true;
    });

  if (financeItems.length > 0) {
    groups.push({ label: "Finance", items: financeItems });
  }

  if (moduleAccess.PREP) {
    const prepItem = navItems.find((i) => i.href === "/prep");
    if (prepItem) groups.push({ label: "Prep", items: [prepItem] });
  }

  if (moduleAccess.BOOKINGS) {
    const bookingsItem = moreItems.find((i) => i.href === "/admin/bookings");
    if (bookingsItem) groups.push({ label: "Bookings", items: [bookingsItem] });
  }

  const moreFiltered = moreItems.filter((item) => {
    if (item.href === "/admin/hq") return moduleAccess.INTELLIGENCE;
    if (item.href === "/admin/bookings") return moduleAccess.BOOKINGS;
    if (item.href === "/admin/prep") return moduleAccess.PREP;
    if (item.href === "/admin/intake") return moduleAccess.FINANCIAL_CORE;
    if (item.href === "/admin/import") return moduleAccess.FINANCIAL_CORE;
    if (item.href === "/admin/bulk-upload") return moduleAccess.FINANCIAL_CORE;
    return true;
  });

  if (moreFiltered.length > 0) {
    groups.push({ label: "More", items: moreFiltered });
  }

  return groups;
}

function renderNavItem(item: AppNavItem, pathname: string) {
  const prefixes = item.matchPrefixes ?? [item.href];
  const active = prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  const Icon = ICONS[item.label] ?? PackageSearch;

  return (
    <DropdownMenuItem key={item.href} asChild>
      <Link
        href={item.href}
        className={cn(
          "flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors",
          active
            ? "bg-accent text-accent-foreground"
            : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        )}
        aria-current={active ? "page" : undefined}
      >
        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
        {item.label}
      </Link>
    </DropdownMenuItem>
  );
}

interface MobileNavProps {
  moduleAccess: Record<string, boolean>;
  restaurantName: string;
  onRestaurantChange: () => void;
  onClose: () => void;
}

export function MobileNav({
  moduleAccess,
  restaurantName,
  onRestaurantChange,
  onClose,
}: MobileNavProps) {
  const pathname = usePathname();
  const groups = getNavGroups(APP_NAV_ITEMS, APP_NAV_MORE_ITEMS, pathname, moduleAccess);

  return (
    <Sheet open={true} onOpenChange={(open) => !open && onClose()}>
      <SheetTrigger asChild>
        <Button variant="outline" size="icon" aria-label="Open navigation menu" className="lg:hidden">
          <span className="sr-only">Open menu</span>
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-80 max-w-[85vw] p-0">
        <SheetHeader className="px-4 py-4 border-b border-border">
          <div className="flex items-center justify-between">
            <SheetTitle className="text-lg font-semibold">Menu</SheetTitle>
            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>
          <div className="mt-4 flex items-center gap-2 px-3 py-2 rounded-lg bg-accent">
            <span className="text-sm font-medium text-accent-foreground truncate">{restaurantName}</span>
            <ChevronRight className="ml-auto h-4 w-4 text-accent-foreground/60" />
          </div>
        </SheetHeader>

        <nav className="flex-1 overflow-y-auto px-4 py-4 space-y-6" aria-label="Main navigation">
          {groups.map((group, groupIndex) => (
            <div key={group.label}>
              <h3 className="mb-2 px-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {group.label}
              </h3>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    className="w-full justify-start px-2 py-1.5 text-sm font-medium"
                    aria-expanded={groupIndex === 0}
                  >
                    <span className="flex-1 text-left">{group.label}</span>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-full p-0 bg-transparent shadow-none">
                  <DropdownMenuGroup>
                    {group.items.map((item) => renderNavItem(item, pathname))}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ))}
        </nav>

        <div className="border-t border-border p-4">
          <Button variant="ghost" className="w-full justify-start" onClick={() => { onRestaurantChange(); onClose(); }}>
            <span className="flex-1 text-left">Switch restaurant</span>
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}