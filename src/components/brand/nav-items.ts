export type AppNavItem = {
  href: string;
  label: string;
  matchPrefixes?: string[];
};

export const APP_NAV_ITEMS: AppNavItem[] = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/ingredients", label: "Ingredients", matchPrefixes: ["/admin/ingredients"] },
  { href: "/admin/recipes", label: "Recipes" },
  { href: "/admin/sales", label: "Sales" },
  { href: "/admin/purchases", label: "Purchases", matchPrefixes: ["/admin/purchases"] },
  { href: "/admin/reports", label: "Reports", matchPrefixes: ["/admin/reports", "/reports", "/chef"] },
  { href: "/admin/import", label: "Import" },
  { href: "/admin/suppliers", label: "Suppliers" },
  { href: "/admin/settings", label: "Settings" },
  { href: "/admin/onboarding", label: "Get Started" },
];
