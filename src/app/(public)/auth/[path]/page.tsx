// src/app/(public)/auth/[path]/page.tsx
// ProfitLens — Minimal pilot-operator auth shell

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
    <main className="flex min-h-screen items-center justify-center bg-[#f5f6f7] px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <ProfitLensLogo className="h-10" />
          <p className="text-sm text-[#5f6b7a]">Pilot operator workspace</p>
        </div>

        <div className="overflow-hidden rounded-2xl border border-[#d6dde5] bg-white shadow-sm">
          <AuthView
            path={path}
            socialLayout="vertical"
            className="max-w-none gap-0 rounded-none border-0 bg-transparent shadow-none"
            classNames={{
              header: "gap-3 border-b border-[#eaeff5] px-6 pb-5 pt-6",
              content: "gap-5 px-6 pb-6 pt-5",
              title: "text-xl font-semibold tracking-[-0.02em] text-[#1f2937]",
              description: "text-sm leading-6 text-[#5f6b7a]",
              continueWith: "gap-3",
            }}
            cardHeader={
              <div className="flex flex-col gap-1.5">
                <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#1f2937]">
                  Sign in to ProfitLens
                </h2>
                <p className="text-sm leading-6 text-[#5f6b7a]">
                  Access your restaurant&apos;s weekly operating view.
                </p>
              </div>
            }
            cardFooter={
              <div className="flex items-center justify-center gap-2 border-t border-[#eaeff5] px-6 py-4">
                <ShieldCheck className="size-3.5 shrink-0 text-[#1f7a63]" />
                <p className="text-xs text-[#5f6b7a]">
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
