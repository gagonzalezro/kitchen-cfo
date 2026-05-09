"use client";

import { AppTopNav } from "@/components/brand/app-top-nav";
import { APP_NAV_ITEMS, APP_NAV_MORE_ITEMS } from "@/components/brand/nav-items";
import { Toaster } from "@/components/ui/sonner";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background">
      <AppTopNav
        navItems={APP_NAV_ITEMS}
        moreItems={APP_NAV_MORE_ITEMS}
      />

      <main className="px-4 py-6 md:px-8">
        <div className="mx-auto flex w-full max-w-[100rem] flex-col gap-6">{children}</div>
      </main>

      <Toaster />
    </div>
  );
}
