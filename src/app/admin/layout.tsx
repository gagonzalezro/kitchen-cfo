import Link from "next/link";
import { LogoutButton } from "@/components/admin/logout-button";

const navItems = [
  { href: "/admin/ingredients", label: "Ingredients" },
  { href: "/admin/recipes", label: "Recipes" },
  { href: "/admin/sales", label: "Sales Upload" },
  { href: "/admin/purchases", label: "Purchases" },
  { href: "/admin/reports", label: "Reports" },
];

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen">
      <aside className="w-48 bg-sidebar text-sidebar-foreground border-r border-sidebar-border flex flex-col shrink-0">
        <div className="p-4 border-b border-sidebar-border">
          <span className="font-semibold text-sm">Kitchen CFO</span>
        </div>
        <nav className="flex-1 p-2 flex flex-col gap-0.5">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="block px-3 py-2 rounded-md text-sm text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="p-2 border-t border-sidebar-border">
          <LogoutButton />
        </div>
      </aside>
      <main className="flex-1 p-6 bg-background overflow-auto">{children}</main>
    </div>
  );
}
