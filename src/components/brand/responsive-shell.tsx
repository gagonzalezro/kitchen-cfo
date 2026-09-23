"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
} from "@/components/ui/sheet";
import { AppSidebar } from "@/components/brand/app-sidebar";
import { MobileNav } from "@/components/brand/mobile-nav";
import { ProfitLensLogo } from "@/components/brand/profitlens-logo";
import { AppTopNavActions } from "@/components/brand/app-top-nav-actions";
import { APP_NAV_ITEMS, APP_NAV_MORE_ITEMS } from "@/components/brand/nav-items";
import { ModuleAccessProvider, useModuleAccess } from "@/components/brand/module-access-context";
import { useSession } from "@/lib/auth-client";

interface ResponsiveShellProps {
  children: React.ReactNode;
  className?: string;
}

function ResponsiveShellInner({
  children,
  className,
}: ResponsiveShellProps & { children: React.ReactNode }) {
  const { data: sessionData } = useSession();
  const restaurantId = sessionData?.user?.restaurantId;
  const { access, loading: accessLoading } = useModuleAccess();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navigationTriggerRef = useRef<HTMLButtonElement>(null);

  const moduleAccess = {
    FINANCIAL_CORE: access.FINANCIAL_CORE?.canReadHistory ?? false,
    BOOKINGS: access.BOOKINGS?.canReadHistory ?? false,
    PREP: access.PREP?.canReadHistory ?? false,
    INTELLIGENCE: access.INTELLIGENCE?.canReadHistory ?? false,
  };

  const handleRestaurantChange = () => {
    setMobileMenuOpen(false);
  };

  if (!restaurantId || accessLoading) {
    return (
      <div className="min-h-screen bg-background">
        <div className="sticky top-0 z-30 h-16 border-b border-border bg-white lg:h-20">
          <div className="flex h-full items-center px-4">
            <ProfitLensLogo className="h-8" />
          </div>
        </div>
        <main className="pl-main">
          <div className="flex h-64 items-center justify-center">
            <p className="text-muted-foreground">Loading...</p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className={cn("min-h-screen bg-background", className)}>
      <a
        href="#main-content"
        className="skip-link"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-30 h-16 border-b border-border bg-white lg:h-20">
        <div className="flex h-full min-w-0 items-center gap-1 px-2 sm:gap-2 sm:px-3 lg:gap-5 lg:px-8">
          <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
            <SheetTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
                className="lg:hidden"
                ref={navigationTriggerRef}
              >
                {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-80 max-w-[85vw] p-0 lg:hidden">
              <MobileNav
                moduleAccess={moduleAccess}
                restaurantName="Current Restaurant"
                onRestaurantChange={() => setMobileMenuOpen(false)}
                onClose={() => setMobileMenuOpen(false)}
                onEscape={() => {
                  setMobileMenuOpen(false);
                  requestAnimationFrame(() => navigationTriggerRef.current?.focus());
                }}
              />
            </SheetContent>
          </Sheet>

          <Link href="/admin" className="hidden shrink-0 rounded-full focus-visible:outline-none lg:block">
            <ProfitLensLogo className="h-8" />
          </Link>

          <div className="mx-auto hidden h-11 w-full max-w-2xl items-center gap-3 rounded-lg border border-border bg-white px-4 text-sm text-muted-foreground lg:flex">
            <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <span className="flex-1">Search ingredients, recipes, reports...</span>
            <kbd className="rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground">⌘ K</kbd>
          </div>

          <div className="ml-auto flex min-w-0 items-center gap-1 lg:gap-4">
            <AppTopNavActions navItems={APP_NAV_ITEMS} moreItems={APP_NAV_MORE_ITEMS} />
          </div>
        </div>
      </header>

      <div className="flex flex-1">
        <aside className="hidden lg:block lg:w-64 flex-shrink-0">
          <AppSidebar moduleAccess={moduleAccess} onNavigate={handleRestaurantChange} />
        </aside>

        <main
          id="main-content"
          className="flex-1 min-w-0 pl-main"
          tabIndex={-1}
        >
          {children}
        </main>
      </div>
    </div>
  );
}

export function ResponsiveShell({ children, className }: ResponsiveShellProps) {
  return (
    <ModuleAccessProvider>
      <ResponsiveShellInner className={className}>
        {children}
      </ResponsiveShellInner>
    </ModuleAccessProvider>
  );
}
