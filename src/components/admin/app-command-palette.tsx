"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  BookOpen,
  Building2,
  Package2,
  Plus,
  Receipt,
  Search,
  TrendingUp,
  UploadCloud,
} from "lucide-react";
import type { AppNavItem } from "@/components/brand/nav-items";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type CommandPaletteItem = {
  id: string;
  label: string;
  href: string;
  description: string;
  keywords: string;
  group: "Navigate" | "Create" | "Workflows";
  icon: LucideIcon;
  isActive?: boolean;
};

const NAV_ITEM_META: Record<
  string,
  { description: string; keywords: string; icon: LucideIcon }
> = {
  "/admin/ingredients": {
    description: "Core ingredient library and AP cost baselines.",
    keywords: "ingredient catalog costs packs vendors",
    icon: Package2,
  },
  "/admin/recipes": {
    description: "Recipes, sub-recipes and batch costing.",
    keywords: "recipes yields batch costing menu",
    icon: BookOpen,
  },
  "/admin/sales": {
    description: "Revenue uploads, coverage and POS history.",
    keywords: "sales upload pos revenue weekly coverage",
    icon: TrendingUp,
  },
  "/admin/purchases": {
    description: "Invoices, purchase normalization and suppliers.",
    keywords: "purchases invoice costs procurement",
    icon: Receipt,
  },
  "/admin/reports": {
    description: "Weekly report review, delivery and chef view.",
    keywords: "reports chef weekly dci narrative",
    icon: BarChart3,
  },
  "/admin/import": {
    description: "Catalog and menu imports into the operating model.",
    keywords: "import marketman menu sync",
    icon: UploadCloud,
  },
  "/admin/suppliers": {
    description: "Supplier registry and attribution checks.",
    keywords: "suppliers vendors procurement contacts",
    icon: Building2,
  },
};

const QUICK_ACTIONS: Array<Omit<CommandPaletteItem, "isActive">> = [
  {
    id: "new-ingredient",
    label: "New Ingredient",
    href: "/admin/ingredients/new",
    description: "Create a new ingredient record and pack setup.",
    keywords: "add create ingredient",
    group: "Create",
    icon: Plus,
  },
  {
    id: "new-recipe",
    label: "New Recipe",
    href: "/admin/recipes/new",
    description: "Create a recipe or sub-recipe entry.",
    keywords: "add create recipe menu item",
    group: "Create",
    icon: Plus,
  },
  {
    id: "sales-upload",
    label: "Sales Upload",
    href: "/admin/sales",
    description: "Jump straight to weekly POS intake.",
    keywords: "upload sales pos file",
    group: "Workflows",
    icon: TrendingUp,
  },
  {
    id: "purchase-intake",
    label: "Purchases Intake",
    href: "/admin/purchases",
    description: "Review invoices, import JSON or add lines manually.",
    keywords: "purchase invoice upload manual entry",
    group: "Workflows",
    icon: Receipt,
  },
];

type AdminCommandPaletteProps = {
  navItems: AppNavItem[];
};

export function AdminCommandPalette({ navItems }: AdminCommandPaletteProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const items = useMemo<CommandPaletteItem[]>(() => {
    const navigationItems = navItems.map((item) => {
      const meta = NAV_ITEM_META[item.href];
      const prefixes = item.matchPrefixes ?? [item.href];
      const isActive = prefixes.some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
      );

      return {
        id: item.href,
        label: item.label,
        href: item.href,
        description: meta?.description ?? "Open this area of the backoffice.",
        keywords: `${meta?.keywords ?? ""} ${prefixes.join(" ")}`.trim(),
        group: "Navigate" as const,
        icon: meta?.icon ?? Search,
        isActive,
      };
    });

    return [
      ...navigationItems,
      ...QUICK_ACTIONS.map((item) => ({
        ...item,
        isActive: pathname === item.href,
      })),
    ];
  }, [navItems, pathname]);

  const groupedItems = useMemo(
    () => ({
      Navigate: items.filter((item) => item.group === "Navigate"),
      Create: items.filter((item) => item.group === "Create"),
      Workflows: items.filter((item) => item.group === "Workflows"),
    }),
    [items]
  );

  const handleShortcut = useEffectEvent((event: KeyboardEvent) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      setOpen((current) => !current);
    }
  });

  useEffect(() => {
    window.addEventListener("keydown", handleShortcut);
    return () => {
      window.removeEventListener("keydown", handleShortcut);
    };
  }, []);

  function handleSelect(href: string) {
    setOpen(false);
    if (pathname !== href) {
      router.push(href);
    }
  }

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        variant="ghost"
        size="sm"
        className="h-8 gap-1.5 rounded-md border-none bg-transparent px-2.5 text-white/60 shadow-none hover:bg-white/8 hover:text-white/90"
        onClick={() => setOpen(true)}
        aria-label="Open quick switch"
      >
        <Search className="size-3.5" />
        <kbd className="rounded border border-white/12 bg-white/6 px-1.5 py-0.5 text-[0.6rem] font-medium text-white/50">
          ⌘K
        </kbd>
      </Button>

      <Dialog open={open} onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) requestAnimationFrame(() => triggerRef.current?.focus());
      }}>
        <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-2xl">
          <DialogHeader className="border-b px-5 py-4 text-left">
            <DialogTitle className="text-base">Quick switch</DialogTitle>
            <DialogDescription>
              Jump across the app and the most common admin workflows.
            </DialogDescription>
          </DialogHeader>

          <Command className="rounded-none">
            <CommandInput placeholder="Search pages and actions..." />
            <CommandList className="max-h-[26rem]">
              <CommandEmpty>No matching page or action.</CommandEmpty>

              {groupedItems.Navigate.length > 0 ? (
                <CommandGroup heading="Navigate">
                  {groupedItems.Navigate.map((item) => (
                    <CommandItem
                      key={item.id}
                      value={`${item.label} ${item.description} ${item.keywords}`}
                      onSelect={() => handleSelect(item.href)}
                      className="items-start gap-3 px-3 py-3"
                    >
                      <item.icon className="mt-0.5 size-4 text-muted-foreground" />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-medium">{item.label}</span>
                          {item.isActive ? (
                            <span className="rounded-md border border-border/70 bg-secondary px-1.5 py-0.5 text-[0.65rem] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                              Current
                            </span>
                          ) : null}
                        </div>
                        <span className="truncate text-xs text-muted-foreground">
                          {item.description}
                        </span>
                      </div>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}

              {(groupedItems.Create.length > 0 || groupedItems.Workflows.length > 0) ? (
                <CommandSeparator />
              ) : null}

              {groupedItems.Create.length > 0 ? (
                <CommandGroup heading="Create">
                  {groupedItems.Create.map((item) => (
                    <CommandItem
                      key={item.id}
                      value={`${item.label} ${item.description} ${item.keywords}`}
                      onSelect={() => handleSelect(item.href)}
                      className="items-start gap-3 px-3 py-3"
                    >
                      <item.icon className="mt-0.5 size-4 text-muted-foreground" />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate font-medium">{item.label}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {item.description}
                        </span>
                      </div>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}

              {groupedItems.Workflows.length > 0 ? (
                <CommandGroup heading="Workflows">
                  {groupedItems.Workflows.map((item) => (
                    <CommandItem
                      key={item.id}
                      value={`${item.label} ${item.description} ${item.keywords}`}
                      onSelect={() => handleSelect(item.href)}
                      className="items-start gap-3 px-3 py-3"
                    >
                      <item.icon className="mt-0.5 size-4 text-muted-foreground" />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate font-medium">{item.label}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {item.description}
                        </span>
                      </div>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}
            </CommandList>
          </Command>

          <div className="flex items-center justify-between gap-3 border-t px-5 py-3 text-xs text-muted-foreground">
            <span>Search, open and move faster without leaving the keyboard.</span>
            <CommandShortcut>Ctrl/⌘ K</CommandShortcut>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
