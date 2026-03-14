// src/app/(public)/auth/[path]/page.tsx
// ProfitLens — Pilot-operator auth shell (dark theme)

import { AuthView } from "@neondatabase/auth/react";
import { ProfitLensLogo } from "@/components/brand/profitlens-logo";
import { ShieldCheck } from "lucide-react";

export const dynamicParams = false;

export async function generateStaticParams() {
  return [
    { path: "sign-in" },
    { path: "sign-up" },
    { path: "forgot-password" },
    { path: "reset-password" },
    { path: "callback" },
    { path: "sign-out" },
  ];
}

export default async function AuthPage({
  params,
}: {
  params: Promise<{ path: string }>;
}) {
  const { path } = await params;

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <ProfitLensLogo className="h-10" theme="dark" />
          <p className="text-sm text-muted-foreground">
            Pilot operator workspace
          </p>
        </div>

        <div className="overflow-hidden rounded-xl border border-border/60 bg-card shadow-sm">
          <AuthView
            path={path}
            socialLayout="vertical"
            className="max-w-none gap-0 rounded-none border-0 bg-transparent shadow-none"
            classNames={{
              header: "gap-3 border-b border-border/60 px-6 pb-5 pt-6",
              content: "gap-5 px-6 pb-6 pt-5",
              title:
                "text-xl font-semibold tracking-[-0.02em] text-foreground",
              description: "text-sm leading-6 text-muted-foreground",
              continueWith: "gap-3",
            }}
            cardHeader={
              <div className="flex flex-col gap-1.5">
                <h2 className="text-xl font-semibold tracking-[-0.02em] text-foreground">
                  Sign in to ProfitLens
                </h2>
                <p className="text-sm leading-6 text-muted-foreground">
                  Access your restaurant&apos;s weekly operating view.
                </p>
              </div>
            }
            cardFooter={
              <div className="flex items-center justify-center gap-2 border-t border-border/60 px-6 py-4">
                <ShieldCheck className="size-3.5 shrink-0 text-primary" />
                <p className="text-xs text-muted-foreground">
                  Secured workspace · Pilot access only
                </p>
              </div>
            }
          />
        </div>
      </div>
    </main>
  );
}
