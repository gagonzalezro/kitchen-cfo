"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  Building2,
  ChevronDown,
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
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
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

interface NavGroup {
  label: string;
  items: AppNavItem[];
}

function getNavGroups(
  navItems: AppNavItem[],
  moreItems: AppNavItem[],
  pathname: string,
  moduleAccess: Record<string, boolean>,
): NavGroup[] {
  const groups: NavGroup[] = [];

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

interface AppSidebarProps {
  moduleAccess: Record<string, boolean>;
  onNavigate?: () => void;
}

export function AppSidebar({ moduleAccess, onNavigate }: AppSidebarProps) {
  const pathname = usePathname();
  const groups = getNavGroups(APP_NAV_ITEMS, APP_NAV_MORE_ITEMS, pathname, moduleAccess);

  return (
    <nav
      className="flex h-full flex-col border-r border-border bg-sidebar"
      aria-label="Main navigation"
    >
      <div className="flex flex-1 overflow-y-auto p-4 space-y-6">
        {groups.map((group, groupIndex) => (
          <div key={group.label}>
            <h3 className="mb-2 px-2 text-xs font-semibold uppercase tracking-wider text-sidebar-foreground/60">
              {group.label}
            </h3>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Collapsible open={groupIndex === 0}>
                  <CollapsibleTrigger asChild>
                    <button
                      className={cn(
                        "w-full flex items-center justify-between px-2 py-1.5 text-sm font-medium rounded-lg transition-colors",
                        "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                      )}
                      aria-expanded={groupIndex === 0}
                    >
                      <span>{group.label}</span>
                      <ChevronDown className="h-4 w-4 text-sidebar-foreground/60 transition-transform duration-200 data-[state=open]:rotate-180" />
                    </button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="overflow-hidden">
                    <DropdownMenuContent align="start" className="w-full p-0 bg-transparent shadow-none">
                      <DropdownMenuGroup>
                        {group.items.map((item) => renderNavItem(item, pathname))}
                      </DropdownMenuGroup>
                    </DropdownMenuContent>
                  </CollapsibleContent>
                </Collapsible>
              </DropdownMenuTrigger>
            </DropdownMenu>
          </div>
        ))}
      </div>

      <div className="border-t border-border p-4">
        <Button variant="ghost" className="w-full justify-start" onClick={onNavigate}>
          <Settings className="mr-2 h-4 w-4" />
          Settings
        </Button>
      </div>
    </nav>
  );
}