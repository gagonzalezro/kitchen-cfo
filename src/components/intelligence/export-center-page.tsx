"use client";

import { Download, FileSpreadsheet, Network, ShieldAlert, TrendingUp } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

type ExportCard = {
  id: string;
  title: string;
  description: string;
  category: string;
  icon: typeof Download;
};

const EXPORT_CARDS: ExportCard[] = [
  {
    id: "ingredient-intelligence",
    title: "Ingredient Intelligence",
    description: "Recurring leakage, waste and purchasing pressure by ingredient.",
    category: "Intelligence",
    icon: TrendingUp,
  },
  {
    id: "supplier-scorecards",
    title: "Supplier Scorecards",
    description: "Supplier spend, volatility and health scores.",
    category: "Intelligence",
    icon: TrendingUp,
  },
  {
    id: "action-memory",
    title: "Action Memory",
    description: "Documented decisions and tracked operational issues.",
    category: "Intelligence",
    icon: ShieldAlert,
  },
  {
    id: "hq-locations",
    title: "HQ Locations",
    description: "Cross-branch report comparison for the current brand.",
    category: "HQ",
    icon: Network,
  },
  {
    id: "hq-ingredients",
    title: "HQ Ingredients",
    description: "Repeated ingredient pressure across branches.",
    category: "HQ",
    icon: Network,
  },
  {
    id: "insight-rules",
    title: "Insight Rules",
    description: "Configured thresholds and their current matches.",
    category: "Rules",
    icon: ShieldAlert,
  },
  {
    id: "reports",
    title: "Weekly Reports",
    description: "Compact weekly report register with DCI and FC%.",
    category: "Core",
    icon: FileSpreadsheet,
  },
  {
    id: "data-health",
    title: "Data Health",
    description: "Recipe coverage, stale prices and missing pack data.",
    category: "Core",
    icon: FileSpreadsheet,
  },
];

function exportCsv(type: string) {
  window.location.href = `/api/admin/export?type=${type}`;
}

export function ExportCenterPage() {
  return (
    <div className="flex flex-col gap-8">
      <AdminPageHeader
        eyebrow="Export Center"
        title="Exports"
        description="Download the new intelligence datasets and the existing support exports from one place."
        metrics={[
          {
            label: "Packages",
            value: EXPORT_CARDS.length,
            description: "available CSV exports",
          },
          {
            label: "Intelligence",
            value: EXPORT_CARDS.filter((item) => item.category === "Intelligence").length,
            description: "ingredient, supplier and memory exports",
          },
          {
            label: "HQ / Rules",
            value: EXPORT_CARDS.filter((item) => item.category === "HQ" || item.category === "Rules").length,
            description: "multi-location and governance exports",
          },
          {
            label: "Core",
            value: EXPORT_CARDS.filter((item) => item.category === "Core").length,
            description: "existing operational CSVs still available",
          },
        ]}
      />

      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {EXPORT_CARDS.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.id} className="gap-0 rounded-xl border-border/45 bg-card/40 py-0 shadow-none backdrop-blur-sm">
              <CardHeader className="gap-3 px-6 py-6">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                      <Icon className="size-4" />
                    </div>
                    <div>
                      <CardTitle className="text-base">{item.title}</CardTitle>
                      <CardDescription>{item.description}</CardDescription>
                    </div>
                  </div>
                  <Badge variant="secondary">{item.category}</Badge>
                </div>
              </CardHeader>
              <CardContent className="px-6 pb-6 pt-0">
                <Button className="w-full" onClick={() => exportCsv(item.id)}>
                  <Download data-icon="inline-start" />
                  Download CSV
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
