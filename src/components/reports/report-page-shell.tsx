import type { ReactNode } from "react";
import { BackLink } from "@/components/admin/back-link";
import { AppTopNav } from "@/components/brand/app-top-nav";
import { AppTopNavActions } from "@/components/brand/app-top-nav-actions";
import { APP_NAV_ITEMS, APP_NAV_MORE_ITEMS } from "@/components/brand/nav-items";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

type ReportPageShellProps = {
  backHref: string;
  backLabel: string;
  actions?: ReactNode;
  meta?: ReactNode;
  notice?: ReactNode;
  summary: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
};

export function ReportPageShell({
  backHref,
  backLabel,
  actions,
  meta,
  notice,
  summary,
  aside,
  children,
  className,
}: ReportPageShellProps) {
  const hasAside = Boolean(aside);

  return (
    <div className="min-h-screen bg-background">
      <AppTopNav
        navItems={APP_NAV_ITEMS}
        moreItems={APP_NAV_MORE_ITEMS}
        utilityAction={<AppTopNavActions navItems={APP_NAV_ITEMS} moreItems={APP_NAV_MORE_ITEMS} />}
      />

      <main className="mx-auto max-w-[96rem] px-4 py-5 sm:px-5 md:px-8 md:py-10">
        <div className={cn("flex flex-col gap-10 md:gap-12", className)}>
          <section className="rounded-[2.25rem] border border-border/34 bg-card/16 px-4 py-4 backdrop-blur-sm motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-400 sm:px-5 md:px-8 md:py-8">
            <div className="flex flex-col gap-6 md:gap-7">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="flex min-w-0 flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <BackLink href={backHref} label={backLabel} />
                    <p className="eyebrow hidden sm:block">Weekly brief</p>
                  </div>
                  <p className="hidden max-w-2xl text-sm leading-6 text-muted-foreground lg:block">
                    One weekly brief, read two ways: ownership starts on the
                    commercial outcome, kitchen follows with execution focus,
                    both grounded in the same evidence.
                  </p>
                  {meta ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {meta}
                    </div>
                  ) : null}
                </div>
                {actions ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {actions}
                  </div>
                ) : null}
              </div>

              <Separator className="bg-border/45" />

              {notice ? <div>{notice}</div> : null}

              <div
                className={cn(
                  "grid gap-8",
                  hasAside
                    ? "xl:grid-cols-[minmax(0,1.24fr)_minmax(18rem,0.76fr)] 2xl:grid-cols-[minmax(0,1.18fr)_minmax(20rem,0.82fr)]"
                    : "grid-cols-1",
                )}
              >
                <div className="min-w-0">{summary}</div>
                {aside ? (
                  <div className="flex flex-col gap-4 xl:sticky xl:top-[7rem] xl:self-start">
                    {aside}
                  </div>
                ) : null}
              </div>
            </div>
          </section>

          <div className="flex flex-col gap-10 md:gap-12">{children}</div>
        </div>
      </main>
    </div>
  );
}
