import Link from "next/link";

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
      <aside className="w-48 bg-gray-900 text-white flex flex-col shrink-0">
        <div className="p-4 border-b border-gray-700">
          <span className="font-semibold text-sm">Kitchen CFO</span>
        </div>
        <nav className="flex-1 p-2">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="block px-3 py-2 rounded text-sm text-gray-300 hover:bg-gray-700 hover:text-white transition-colors"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>
      <main className="flex-1 p-6 bg-white overflow-auto">{children}</main>
    </div>
  );
}
