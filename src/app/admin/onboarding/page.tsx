"use client";

// /admin/onboarding — 3-step guide for new restaurants
// Step 1: Upload invoices → Step 2: Enter sales → Step 3: Generate first report

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Camera,
  CheckCircle2,
  ChefHat,
  FileText,
  Receipt,
  ShoppingCart,
  TrendingUp,
  ArrowRight,
} from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

type ReadinessData = {
  hasSales: boolean;
  hasPurchases: boolean;
  hasReports: boolean;
  salesCount: number;
  purchaseCount: number;
  reportCount: number;
};

const STEPS = [
  {
    number: 1,
    title: "Upload supplier invoices",
    description: "Upload 1-2 weeks of invoices. Photo scan or JSON — either works.",
    icon: Receipt,
    href: "/admin/purchases",
    altHref: "/admin/purchases/scan",
    altLabel: "Scan photo",
    dataKey: "hasPurchases" as const,
    countKey: "purchaseCount" as const,
    countLabel: "invoices uploaded",
  },
  {
    number: 2,
    title: "Enter weekly sales",
    description: "Upload POS export or enter daily totals manually. 7 days is ideal.",
    icon: ShoppingCart,
    href: "/admin/sales",
    dataKey: "hasSales" as const,
    countKey: "salesCount" as const,
    countLabel: "sales batches",
  },
  {
    number: 3,
    title: "Generate your first report",
    description: "The engine will analyze your data and produce a weekly profit brief.",
    icon: TrendingUp,
    href: "/admin/reports",
    dataKey: "hasReports" as const,
    countKey: "reportCount" as const,
    countLabel: "reports generated",
  },
];

export default function OnboardingPage() {
  const session = useSession();
  const [readiness, setReadiness] = useState<ReadinessData | null>(null);

  useEffect(() => {
    if (session.isPending || !session.data) return;
    let cancelled = false;
    Promise.all([
      fetch("/api/sales").then((r) => r.json()),
      fetch("/api/purchases").then((r) => r.json()),
      fetch("/api/reports").then((r) => r.json()),
    ]).then(([sales, purchases, reports]) => {
      if (cancelled) return;
      setReadiness({
        hasSales: Array.isArray(sales) && sales.length > 0,
        hasPurchases: Array.isArray(purchases) && purchases.length > 0,
        hasReports: Array.isArray(reports) && reports.length > 0,
        salesCount: Array.isArray(sales) ? sales.length : 0,
        purchaseCount: Array.isArray(purchases) ? purchases.length : 0,
        reportCount: Array.isArray(reports) ? reports.length : 0,
      });
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [session.isPending, session.data]);

  const completedSteps = readiness
    ? STEPS.filter((s) => readiness[s.dataKey]).length
    : 0;

  return (
    <div className="flex flex-col gap-8">
      {/* Hero */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <ChefHat className="size-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-[-0.025em]">Get started with ProfitLens</h1>
            <p className="text-sm text-muted-foreground">
              Three steps to your first weekly profit report. Takes under 15 minutes.
            </p>
          </div>
        </div>

        {/* Progress */}
        <div className="flex items-center gap-2">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-secondary">
            <div
              className="h-full rounded-full bg-primary transition-all duration-500"
              style={{ width: `${(completedSteps / 3) * 100}%` }}
            />
          </div>
          <span className="text-xs font-medium text-muted-foreground">
            {completedSteps}/3 complete
          </span>
        </div>
      </div>

      {/* Steps */}
      <div className="flex flex-col gap-4">
        {STEPS.map((step) => {
          const done = readiness?.[step.dataKey] ?? false;
          const count = readiness?.[step.countKey] ?? 0;

          return (
            <Card
              key={step.number}
              className={`rounded-xl border shadow-none transition-colors ${
                done
                  ? "border-(--tone-success-border) bg-(--tone-success-bg)/10"
                  : "border-border/70 bg-secondary/50"
              }`}
            >
              <CardContent className="flex items-center gap-5 px-6 py-5">
                <div
                  className={`flex size-12 shrink-0 items-center justify-center rounded-2xl ${
                    done
                      ? "bg-(--tone-success-bg) text-(--tone-success-foreground)"
                      : "bg-background/55 text-primary"
                  }`}
                >
                  {done ? <CheckCircle2 className="size-5" /> : <step.icon className="size-5" />}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold">{step.title}</h3>
                    {done && (
                      <Badge variant="secondary" className="text-[10px]">
                        {count} {step.countLabel}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{step.description}</p>
                </div>

                <div className="flex shrink-0 gap-2">
                  {step.altHref && !done && (
                    <Button variant="ghost" size="sm" asChild>
                      <Link href={step.altHref}>
                        <Camera className="mr-1 size-3.5" />
                        {step.altLabel}
                      </Link>
                    </Button>
                  )}
                  <Button variant={done ? "ghost" : "default"} size="sm" asChild>
                    <Link href={step.href}>
                      {done ? "View" : "Start"}
                      <ArrowRight className="ml-1 size-3.5" />
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* All done CTA */}
      {completedSteps === 3 && (
        <Card className="rounded-xl border border-(--tone-success-border) bg-(--tone-success-bg)/15 shadow-none">
          <CardContent className="flex items-center justify-between px-6 py-5">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="size-5 text-(--tone-success-foreground)" />
              <div>
                <p className="text-sm font-semibold text-(--tone-success-foreground)">You&apos;re all set</p>
                <p className="text-xs text-muted-foreground">Your weekly reports are ready. Head to the dashboard for the overview.</p>
              </div>
            </div>
            <Button asChild>
              <Link href="/admin">
                <FileText className="mr-1 size-4" />
                Dashboard
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
