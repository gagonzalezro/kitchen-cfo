export type AppNavItem = {
  href: string;
  label: string;
  matchPrefixes?: string[];
};

/** Primary nav — always visible in topbar */
export const APP_NAV_ITEMS: AppNavItem[] = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/intelligence", label: "Intelligence", matchPrefixes: ["/admin/intelligence"] },
  { href: "/admin/ingredients", label: "Ingredients", matchPrefixes: ["/admin/ingredients"] },
  { href: "/admin/recipes", label: "Recipes" },
  { href: "/admin/sales", label: "Sales" },
  { href: "/admin/purchases", label: "Purchases", matchPrefixes: ["/admin/purchases"] },
  { href: "/prep", label: "Prep List", matchPrefixes: ["/prep"] },
  { href: "/admin/reports", label: "Reports", matchPrefixes: ["/admin/reports", "/reports", "/chef"] },
  { href: "/admin/settings", label: "Settings" },
];

/** Secondary nav — collapsed under "More" dropdown */
export const APP_NAV_MORE_ITEMS: AppNavItem[] = [
  { href: "/admin/intake", label: "Quick Start", matchPrefixes: ["/admin/intake"] },
  { href: "/admin/bulk-upload", label: "Bulk Upload" },
  { href: "/admin/import", label: "Import" },
  { href: "/admin/prep", label: "Prep Config", matchPrefixes: ["/admin/prep"] },
  { href: "/admin/suppliers", label: "Suppliers" },
  { href: "/admin/bookings", label: "Bookings", matchPrefixes: ["/admin/bookings"] },
  { href: "/admin/hq", label: "HQ", matchPrefixes: ["/admin/hq"] },
  { href: "/admin/rules", label: "Rules", matchPrefixes: ["/admin/rules"] },
  { href: "/admin/exports", label: "Exports", matchPrefixes: ["/admin/exports"] },
  { href: "/admin/onboarding", label: "Get Started" },
];
