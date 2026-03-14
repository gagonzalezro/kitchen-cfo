"use client";

import { AppTopNav } from "@/components/brand/app-top-nav";
import { LogoutButton } from "@/components/admin/logout-button";
import { Toaster } from "@/components/ui/sonner";

const navItems = [
  { href: "/admin/ingredients", label: "Ingredients", matchPrefixes: ["/admin/ingredients"] },
  { href: "/admin/recipes", label: "Recipes" },
  { href: "/admin/sales", label: "Sales" },
  { href: "/admin/purchases", label: "Purchases", matchPrefixes: ["/admin/purchases"] },
  { href: "/admin/reports", label: "Reports", matchPrefixes: ["/admin/reports", "/reports"] },
  { href: "/admin/import", label: "Import" },
  { href: "/admin/suppliers", label: "Suppliers" },
];

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background">
      <AppTopNav
        navItems={navItems}
        trailingAction={<LogoutButton />}
      />

      <main className="container mx-auto px-4 py-6 md:px-8 md:py-8 max-w-7xl">
        <div className="flex flex-col gap-8">{children}</div>
      </main>

      <Toaster />
    </div>
  );
}
