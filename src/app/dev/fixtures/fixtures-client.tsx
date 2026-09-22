"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfidenceBadge } from "@/components/reports/confidence-badge";
import { DegradedModeBanner } from "@/components/reports/degraded-mode-banner";
import { CoverageGapAlert } from "@/components/reports/coverage-gap-alert";
import { ReportSummary } from "@/components/reports/report-summary";
import { ReportPageShell } from "@/components/reports/report-page-shell";
import { APP_NAV_ITEMS, APP_NAV_MORE_ITEMS } from "@/components/brand/nav-items";
import { AppTopNav } from "@/components/brand/app-top-nav";
import { AppTopNavActions } from "@/components/brand/app-top-nav-actions";
import type { DecisionAction, DecisionTone, DecisionDriver, DecisionNumber, DecisionContextItem } from "@/services/reports/report-decision-brief";

const MOCK_DECISION_BRIEF = {
  restaurant: "Demo Restaurant",
  weekStart: "2026-09-14",
  weekEnd: "2026-09-20",
  status: "SENT" as const,
  narrativeStatus: "GENERATED" as const,
  headline: "You lost $2,840 this week",
  recoveryLine: "$1,920 estimated opportunity (not recovered cash)",
  confidenceLabel: "Medium confidence",
  confidenceTone: "warning" as DecisionTone,
  confidenceNote: "Some data is still incomplete — treat this as directional.",
  numbers: [
    { label: "Variance", value: "$2,840", note: "above plan", tone: "danger" as DecisionTone },
    { label: "Recoverable", value: "$1,920", note: "if top actions land", tone: "warning" as DecisionTone },
    { label: "Sales", value: "$28,450", note: "this week", tone: "default" as DecisionTone },
  ] as DecisionNumber[],
  drivers: [
    { id: "1", title: "Tomatoes: supplier pricing moved against you", detail: "Review supplier pricing or compare backup suppliers.", impactAud: 1200, tone: "warning" as DecisionTone },
    { id: "2", title: "Chicken: usage ran above recipe target", detail: "Tighten prep and portioning.", impactAud: 890, tone: "warning" as DecisionTone },
    { id: "3", title: "Lettuce: combined price and usage pressure", detail: "Supplier pricing and prep both need attention.", impactAud: 650, tone: "danger" as DecisionTone },
  ] as DecisionDriver[],
  actions: [
    { id: "1", title: "Review Tomatoes supplier pricing before next order", detail: "Owner · This week · $1,200 at stake", impactAud: 1200, owner: "Owner" as const, due: "This week" as const, tone: "warning" as DecisionTone, evidence: [] },
    { id: "2", title: "Tighten Chicken prep today", detail: "Kitchen · Today · $890 at stake", impactAud: 890, owner: "Kitchen" as const, due: "Today" as const, tone: "warning" as DecisionTone, evidence: [] },
    { id: "3", title: "Fix Lettuce supplier and prep this week", detail: "Owner + kitchen · This week · $650 at stake", impactAud: 650, owner: "Shared" as const, due: "This week" as const, tone: "danger" as DecisionTone, evidence: [] },
  ] as DecisionAction[],
  contextPreview: "Food Cost 28.5% vs 25.0% target · Coverage 72% recipe coverage · Sales Days 5/7 captured this week",
  contextItems: [
    { label: "Food Cost", value: "28.5%", note: "vs 25.0% target" },
    { label: "Coverage", value: "72%", note: "recipe coverage" },
    { label: "Sales Days", value: "5/7", note: "captured this week" },
    { label: "Narrative", value: "Ready", note: "owner and kitchen briefs available" },
    { label: "Confidence", value: "Medium confidence", note: "treat as directional" },
  ] as DecisionContextItem[],
};

const MOCK_DECISION_BRIEF_ZERO = {
  ...MOCK_DECISION_BRIEF,
  headline: "You were on plan this week",
  recoveryLine: "No meaningful estimated opportunity found",
  confidenceLabel: "High confidence",
  confidenceTone: "success" as DecisionTone,
  confidenceNote: null,
  narrativeStatus: "GENERATED" as const,
  numbers: [
    { label: "Variance", value: "$0", note: "on plan", tone: "default" as DecisionTone },
    { label: "Recoverable", value: "$0", note: "none flagged", tone: "success" as DecisionTone },
    { label: "Sales", value: "$0", note: "this week", tone: "default" as DecisionTone },
  ] as DecisionNumber[],
  drivers: [] as DecisionDriver[],
  actions: [] as DecisionAction[],
  contextItems: [
    { label: "Food Cost", value: "25.0%", note: "vs 25.0% target" },
    { label: "Coverage", value: "100%", note: "recipe coverage" },
    { label: "Sales Days", value: "7/7", note: "captured this week" },
    { label: "Narrative", value: "Ready", note: "owner and kitchen briefs available" },
    { label: "Confidence", value: "High confidence", note: "safe to act directly" },
  ] as DecisionContextItem[],
};

const MOCK_DECISION_BRIEF_UNAVAILABLE = {
  ...MOCK_DECISION_BRIEF,
  headline: "Baseline unavailable — no theoretical to compare against",
  recoveryLine: "No meaningful estimated opportunity found",
  confidenceLabel: "Low confidence",
  confidenceTone: "danger" as DecisionTone,
  confidenceNote: "Data is partial - food cost may be understated.",
  narrativeStatus: "FAILED" as const,
  numbers: [
    { label: "Variance", value: "Not available", note: "baseline unavailable", tone: "default" as DecisionTone },
    { label: "Recoverable", value: "Not available", note: "insufficient data", tone: "default" as DecisionTone },
    { label: "Sales", value: "$12,340", note: "this week", tone: "default" as DecisionTone },
  ] as DecisionNumber[],
  drivers: [
    { id: "1", title: "Data coverage is incomplete", detail: "Numbers are directional until coverage improves.", impactAud: 0, tone: "warning" as DecisionTone },
  ] as DecisionDriver[],
  actions: [
    { id: "1", title: "Fix data coverage before trusting the numbers", detail: "Owner + kitchen · This week · $0 at stake", impactAud: 0, owner: "Shared" as const, due: "This week" as const, tone: "warning" as DecisionTone, evidence: [] },
  ] as DecisionAction[],
  contextItems: [
    { label: "Food Cost", value: "Not available", note: "insufficient recipe coverage" },
    { label: "Coverage", value: "34%", note: "recipe coverage" },
    { label: "Sales Days", value: "2/7", note: "captured this week" },
    { label: "Narrative", value: "Failed", note: "use the grounded data below" },
    { label: "Confidence", value: "Low confidence", note: "treat as directional" },
  ] as DecisionContextItem[],
};

const MOCK_DECISION_BRIEF_NARRATIVE_FAILED = {
  ...MOCK_DECISION_BRIEF,
  narrativeStatus: "FAILED" as const,
  confidenceNote: "Some data is still incomplete — treat this as directional. Written summary unavailable.",
};

export function FixturesGalleryClient() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setMounted(true), 0);
    return () => clearTimeout(timer);
  }, []);

  if (!mounted) {
    return (
      <div className="min-h-screen bg-background">
        <AppTopNav
          navItems={APP_NAV_ITEMS}
          moreItems={APP_NAV_MORE_ITEMS}
          utilityAction={<AppTopNavActions navItems={APP_NAV_ITEMS} moreItems={APP_NAV_MORE_ITEMS} />}
        />
        <main className="pl-main">
          <Skeleton className="h-8 w-1/4" />
          <Skeleton className="h-64 w-full" />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <AppTopNav
        navItems={APP_NAV_ITEMS}
        moreItems={APP_NAV_MORE_ITEMS}
        utilityAction={<AppTopNavActions navItems={APP_NAV_ITEMS} moreItems={APP_NAV_MORE_ITEMS} />}
      />

      <main className="pl-main">
        <div className="flex flex-col gap-8">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-foreground">Fixtures Gallery</h1>
            <p className="mt-2 text-muted-foreground">
              Development-only gallery showing all component states. <strong>Demo data</strong> — not from a real restaurant.
            </p>
          </div>

          <Tabs defaultValue="metrics" className="w-full">
            <TabsList className="grid w-full grid-cols-5">
              <TabsTrigger value="metrics">Metrics</TabsTrigger>
              <TabsTrigger value="briefs">Weekly Brief</TabsTrigger>
              <TabsTrigger value="states">Alerts & States</TabsTrigger>
              <TabsTrigger value="forms">Forms & Inputs</TabsTrigger>
              <TabsTrigger value="tables">Tables</TabsTrigger>
            </TabsList>

            <TabsContent value="metrics" className="mt-6">
              <h2 className="text-xl font-semibold mb-4">Metric States</h2>
              <div className="pl-section-grid">
                <Card>
                  <CardHeader>
                    <CardTitle>Available — Positive Value</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ReportSummary brief={MOCK_DECISION_BRIEF} addDataHref="/admin/intake" />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Available — Zero Value</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ReportSummary brief={MOCK_DECISION_BRIEF_ZERO} addDataHref="/admin/intake" />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Unavailable — Insufficient Data</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ReportSummary brief={MOCK_DECISION_BRIEF_UNAVAILABLE} addDataHref="/admin/intake" />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Narrative Failed — Metrics Available</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ReportSummary brief={MOCK_DECISION_BRIEF_NARRATIVE_FAILED} addDataHref="/admin/intake" />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Loading Skeleton</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      <Skeleton className="h-8 w-1/3" />
                      <Skeleton className="h-4 w-1/2" />
                      <div className="grid gap-3 md:grid-cols-3">
                        <Skeleton className="h-24 w-full" />
                        <Skeleton className="h-24 w-full" />
                        <Skeleton className="h-24 w-full" />
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Error State</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <Alert variant="destructive">
                      <AlertTitle>We couldn&apos;t load this report</AlertTitle>
                      <AlertDescription>
                        The report may have been deleted or you may not have access.{" "}
                        <Button variant="outline" size="sm" className="mt-2">
                          Try again
                        </Button>
                      </AlertDescription>
                    </Alert>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Read-Only (No Edit Permission)</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <Alert>
                      <AlertTitle>View only</AlertTitle>
                      <AlertDescription>
                        You can view this information, but editing is unavailable. Contact your account
                        administrator for write access.
                      </AlertDescription>
                    </Alert>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>No Add Data Access (Permission Restricted)</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ReportSummary brief={MOCK_DECISION_BRIEF} />
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="briefs" className="mt-6">
              <h2 className="text-xl font-semibold mb-4">Weekly Brief — Full Page</h2>
              <div className="pl-section-grid">
                <Card className="md:col-span-2">
                  <CardHeader>
                    <CardTitle>Complete Brief — Medium Confidence</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ReportPageShell
                      backHref="/admin/reports"
                      backLabel="Back to All Reports"
                      actions={
                        <div className="flex gap-2">
                          <Button variant="outline" size="sm">PDF</Button>
                          <Button variant="outline" size="sm">Chef Panel</Button>
                        </div>
                      }
                      meta={<ConfidenceBadge level="MEDIUM" />}
                      notice={
                        <DegradedModeBanner
                          level="MEDIUM"
                          reasons={["Missing purchases for 2 days", "Recipe coverage 72%"]}
                          affectedAreas={["Weekly Decision Brief", "Q&A answers", "Variance interpretation"]}
                          nextAction="Fill missing sales, purchase, recipe, or conversion data before making large operating changes."
                        />
                      }
                      summary={<ReportSummary brief={MOCK_DECISION_BRIEF} addDataHref="/admin/intake" />}
                    >
                      <div className="space-y-8">
                        <section>
                          <h3 className="text-lg font-semibold mb-4">Data Quality</h3>
                          <CoverageGapAlert
                            coveragePct={72}
                            missingInputs={["Complete recipes for 8 menu items", "Purchases for Mon/Tue"]}
                            affectedCalculation="Food cost and recoverable margin are directional only"
                            unlockAction="Import missing purchases and complete recipe mappings"
                          />
                        </section>
                        <section>
                          <h3 className="text-lg font-semibold mb-4">Unavailable Calculations</h3>
                          <Alert>
                            <AlertTitle>Week-over-week comparison unavailable</AlertTitle>
                            <AlertDescription>
                              The previous week has fewer than 3 sales days. Import or enter at least 3 sales
                              days for the prior week.
                            </AlertDescription>
                          </Alert>
                        </section>
                      </div>
                    </ReportPageShell>
                  </CardContent>
                </Card>

                <Card className="md:col-span-2">
                  <CardHeader>
                    <CardTitle>Complete Brief — High Confidence (Zero Variance)</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ReportPageShell
                      backHref="/admin/reports"
                      backLabel="Back to All Reports"
                      actions={
                        <div className="flex gap-2">
                          <Button variant="outline" size="sm">PDF</Button>
                          <Button variant="outline" size="sm">Chef Panel</Button>
                        </div>
                      }
                      meta={<ConfidenceBadge level="HIGH" />}
                      notice={null}
                      summary={<ReportSummary brief={MOCK_DECISION_BRIEF_ZERO} addDataHref="/admin/intake" />}
                    >
                      <p className="text-muted-foreground">All metrics available. No degraded mode banner shown.</p>
                    </ReportPageShell>
                  </CardContent>
                </Card>

                <Card className="md:col-span-2">
                  <CardHeader>
                    <CardTitle>Brief — Low Confidence / Data Gaps</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ReportPageShell
                      backHref="/admin/reports"
                      backLabel="Back to All Reports"
                      actions={
                        <div className="flex gap-2">
                          <Button variant="outline" size="sm">PDF</Button>
                          <Button variant="outline" size="sm">Chef Panel</Button>
                        </div>
                      }
                      meta={<ConfidenceBadge level="LOW" />}
                      notice={
                        <DegradedModeBanner
                          level="LOW"
                          reasons={["Sales days: 2/7", "Recipe coverage: 34%", "Missing purchases: 5 days"]}
                          affectedAreas={["Weekly Decision Brief", "Q&A answers", "Variance and recoverable margin interpretation"]}
                          nextAction="Fill missing sales, purchase, recipe, or conversion data before making large operating changes."
                        />
                      }
                      summary={<ReportSummary brief={MOCK_DECISION_BRIEF_UNAVAILABLE} addDataHref="/admin/intake" />}
                    >
                      <div className="space-y-8">
                        <section>
                          <h3 className="text-lg font-semibold mb-4">Data Quality</h3>
                          <CoverageGapAlert
                            coveragePct={34}
                            missingInputs={["Complete recipes for 22 menu items", "Purchases for 5 days", "Unit conversions for 12 ingredients"]}
                            affectedCalculation="Food cost, variance, and recoverable margin cannot be calculated"
                            unlockAction="Import missing purchases and complete recipe mappings"
                          />
                        </section>
                        <section>
                          <h3 className="text-lg font-semibold mb-4">Unavailable Calculations</h3>
                          <Alert>
                            <AlertTitle>Week-over-week comparison unavailable</AlertTitle>
                            <AlertDescription>
                              The previous week has fewer than 3 sales days. Import or enter at least 3 sales
                              days for the prior week.
                            </AlertDescription>
                          </Alert>
                          <Alert>
                            <AlertTitle>Variance unavailable</AlertTitle>
                            <AlertDescription>
                              No theoretical baseline to compare against. Complete recipe mappings and import
                              purchases for at least 3 sales days.
                            </AlertDescription>
                          </Alert>
                        </section>
                      </div>
                    </ReportPageShell>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="states" className="mt-6">
              <h2 className="text-xl font-semibold mb-4">Alert & State Components</h2>
              <div className="pl-section-grid">
                <Card>
                  <CardHeader>
                    <CardTitle>Confidence Badges</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex items-center gap-3">
                      <ConfidenceBadge level="HIGH" />
                      <span className="text-sm text-muted-foreground">HIGH — Enough data to act directly</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <ConfidenceBadge level="MEDIUM" />
                      <span className="text-sm text-muted-foreground">MEDIUM — Directional only</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <ConfidenceBadge level="LOW" />
                      <span className="text-sm text-muted-foreground">LOW — Starting signal only</span>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Degraded Mode Banner</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <DegradedModeBanner
                      level="MEDIUM"
                      reasons={["Missing purchases for 2 days", "Recipe coverage 72%"]}
                      affectedAreas={["Weekly Decision Brief", "Q&A answers", "Variance interpretation"]}
                      nextAction="Fill missing sales, purchase, recipe, or conversion data before making large operating changes."
                    />
                    <DegradedModeBanner
                      level="LOW"
                      reasons={["Sales days: 2/7", "Recipe coverage: 34%", "Missing purchases: 5 days"]}
                      affectedAreas={["Weekly Decision Brief", "Q&A answers", "Variance and recoverable margin interpretation"]}
                      nextAction="Fill missing sales, purchase, recipe, or conversion data before making large operating changes."
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Coverage Gap Alerts</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <CoverageGapAlert
                      coveragePct={72}
                      missingInputs={["Complete recipes for 8 menu items", "Purchases for Mon/Tue"]}
                      affectedCalculation="Food cost and recoverable margin are directional only"
                      unlockAction="Import missing purchases and complete recipe mappings"
                    />
                    <CoverageGapAlert
                      coveragePct={34}
                      missingInputs={["Complete recipes for 22 menu items", "Purchases for 5 days", "Unit conversions for 12 ingredients"]}
                      affectedCalculation="Food cost, variance, and recoverable margin cannot be calculated"
                      unlockAction="Import missing purchases and complete recipe mappings"
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Success / Warning / Danger / Info Alerts</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <Alert className="tone-success">
                      <AlertTitle>Import completed</AlertTitle>
                      <AlertDescription>42 rows accepted, 3 rejected. Review rejected rows below.</AlertDescription>
                    </Alert>
                    <Alert className="tone-warning">
                      <AlertTitle>Partial import</AlertTitle>
                      <AlertDescription>28 rows accepted, 14 rejected. Some rows need manual correction.</AlertDescription>
                    </Alert>
                    <Alert variant="destructive">
                      <AlertTitle>Import failed</AlertTitle>
                      <AlertDescription>Could not process the file. Check format and try again.</AlertDescription>
                    </Alert>
                    <Alert>
                      <AlertTitle>Info</AlertTitle>
                      <AlertDescription>Your weekly brief will be generated on Monday morning.</AlertDescription>
                    </Alert>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Empty States</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="text-center py-8">
                      <svg className="mx-auto h-12 w-12 text-muted-foreground/50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      <h3 className="mt-4 text-lg font-medium text-foreground">No reports yet</h3>
                      <p className="mt-2 text-sm text-muted-foreground">Generate your first weekly brief by adding sales and purchase data.</p>
                      <Button className="mt-4" variant="default">Add data</Button>
                    </div>
                    <div className="text-center py-8">
                      <svg className="mx-auto h-12 w-12 text-muted-foreground/50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
                      </svg>
                      <h3 className="mt-4 text-lg font-medium text-foreground">No purchases match</h3>
                      <p className="mt-2 text-sm text-muted-foreground">Try adjusting your filters or clear them to see all purchases.</p>
                      <Button variant="outline" className="mt-4">Clear filters</Button>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="forms" className="mt-6">
              <h2 className="text-xl font-semibold mb-4">Forms & Inputs</h2>
              <div className="pl-section-grid">
                <Card>
                  <CardHeader>
                    <CardTitle>Input States</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4 max-w-md">
                    <div className="space-y-2">
                      <Label htmlFor="default-input">Default</Label>
                      <Input id="default-input" placeholder="Enter value..." defaultValue="Sample value" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="error-input">Error</Label>
                      <Input id="error-input" aria-invalid="true" aria-describedby="error-desc" defaultValue="Invalid value" className="border-destructive focus-visible:ring-destructive" />
                      <p id="error-desc" className="text-sm text-destructive">This field is required</p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="disabled-input">Disabled</Label>
                      <Input id="disabled-input" disabled placeholder="Not editable" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="readonly-input">Read-only</Label>
                      <Input id="readonly-input" readOnly defaultValue="Pre-filled value" />
                      <p className="text-xs text-muted-foreground">This value is set by the system and cannot be changed.</p>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Select States</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4 max-w-md">
                    <div className="space-y-2">
                      <Label htmlFor="default-select">Default</Label>
                      <Select>
                        <SelectTrigger id="default-select">
                          <SelectValue placeholder="Select an option" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="sales">Sales</SelectItem>
                          <SelectItem value="purchases">Purchases</SelectItem>
                          <SelectItem value="inventory">Inventory</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="error-select">Error</Label>
                      <Select>
                        <SelectTrigger id="error-select" className="border-destructive focus-visible:ring-destructive" aria-invalid="true" aria-describedby="select-error">
                          <SelectValue placeholder="Select an option" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="sales">Sales</SelectItem>
                          <SelectItem value="purchases">Purchases</SelectItem>
                        </SelectContent>
                      </Select>
                      <p id="select-error" className="text-sm text-destructive">Please select a valid option</p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="disabled-select">Disabled</Label>
                      <Select>
                        <SelectTrigger id="disabled-select" disabled>
                          <SelectValue placeholder="Not available" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="sales">Sales</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Button Variants & States</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex flex-wrap gap-3">
                      <Button>Default</Button>
                      <Button variant="outline">Outline</Button>
                      <Button variant="ghost">Ghost</Button>
                      <Button variant="destructive">Destructive</Button>
                      <Button variant="secondary">Secondary</Button>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <Button size="sm">Small</Button>
                      <Button size="default">Default</Button>
                      <Button size="lg">Large</Button>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <Button disabled>Disabled</Button>
                      <Button aria-busy="true" disabled>Loading</Button>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <Button asChild>
                        <a href="#">Link styled as button</a>
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Badges</CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-wrap gap-2">
                    <Badge variant="default">Default</Badge>
                    <Badge variant="secondary">Secondary</Badge>
                    <Badge variant="destructive">Destructive</Badge>
                    <Badge variant="outline">Outline</Badge>
                    <Badge className="tone-success">Success</Badge>
                    <Badge className="tone-warning">Warning</Badge>
                    <Badge className="tone-danger">Danger</Badge>
                    <Badge className="tone-neutral">Neutral</Badge>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="tables" className="mt-6">
              <h2 className="text-xl font-semibold mb-4">Tables</h2>
              <div className="pl-section-grid">
                <Card className="md:col-span-2">
                  <CardHeader>
                    <CardTitle>Desktop Table — Purchases</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="pl-table-region">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Date</TableHead>
                            <TableHead>Supplier</TableHead>
                            <TableHead className="text-right">Amount</TableHead>
                            <TableHead className="text-right">Unit Cost</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          <TableRow>
                            <TableCell>2026-09-15</TableCell>
                            <TableCell>Fresh Produce Co</TableCell>
                            <TableCell className="text-right tabular-nums">$1,240.00</TableCell>
                            <TableCell className="text-right tabular-nums">$4.50/kg</TableCell>
                            <TableCell><Badge variant="secondary">Matched</Badge></TableCell>
                            <TableCell>
                              <Button variant="ghost" size="sm">View</Button>
                            </TableCell>
                          </TableRow>
                          <TableRow>
                            <TableCell>2026-09-14</TableCell>
                            <TableCell>Meat Suppliers Ltd</TableCell>
                            <TableCell className="text-right tabular-nums">$3,890.00</TableCell>
                            <TableCell className="text-right tabular-nums">$12.80/kg</TableCell>
                            <TableCell><Badge variant="default">Pending review</Badge></TableCell>
                            <TableCell>
                              <Button variant="ghost" size="sm">Review</Button>
                            </TableCell>
                          </TableRow>
                          <TableRow>
                            <TableCell>2026-09-13</TableCell>
                            <TableCell>Dairy Direct</TableCell>
                            <TableCell className="text-right tabular-nums">$567.00</TableCell>
                            <TableCell className="text-right tabular-nums">$3.20/L</TableCell>
                            <TableCell><Badge className="tone-warning">Price variance</Badge></TableCell>
                            <TableCell>
                              <Button variant="ghost" size="sm">View</Button>
                            </TableCell>
                          </TableRow>
                          <TableRow>
                            <TableCell>2026-09-12</TableCell>
                            <TableCell>Long Supplier Name That Wraps On Mobile</TableCell>
                            <TableCell className="text-right tabular-nums">$2,100.00</TableCell>
                            <TableCell className="text-right tabular-nums">$8.75/kg</TableCell>
                            <TableCell><Badge variant="secondary">Matched</Badge></TableCell>
                            <TableCell>
                              <Button variant="ghost" size="sm">View</Button>
                            </TableCell>
                          </TableRow>
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
                </Card>

                <Card className="md:col-span-2">
                  <CardHeader>
                    <CardTitle>Mobile Stacked — Import Review</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      {[
                        { row: 3, field: "Unit", received: "kg", expected: "each", cause: "Unit mismatch", fix: "Convert to each or update recipe" },
                        { row: 7, field: "Quantity", received: "0", expected: ">0", cause: "Zero quantity", fix: "Enter correct quantity" },
                        { row: 12, field: "Ingredient", received: "Tomato", expected: "Roma Tomato", cause: "Unknown ingredient", fix: "Map to existing or create new" },
                      ].map((item, i) => (
                        <div key={i} className="rounded-xl border border-border bg-card p-4">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-2">
                              <Badge variant="outline" className="text-xs">Row {item.row}</Badge>
                              <Badge variant="destructive" className="text-xs">Rejected</Badge>
                            </div>
                          </div>
                          <div className="mt-3 grid gap-2 text-sm">
                            <div className="flex gap-2">
                              <span className="text-muted-foreground w-24">Field:</span>
                              <span className="font-medium">{item.field}</span>
                            </div>
                            <div className="flex gap-2">
                              <span className="text-muted-foreground w-24">Received:</span>
                              <span className="font-mono text-destructive">{item.received}</span>
                            </div>
                            <div className="flex gap-2">
                              <span className="text-muted-foreground w-24">Expected:</span>
                              <span className="font-mono text-success">{item.expected}</span>
                            </div>
                            <div className="flex gap-2">
                              <span className="text-muted-foreground w-24">Cause:</span>
                              <span>{item.cause}</span>
                            </div>
                            <div className="flex gap-2">
                              <span className="text-muted-foreground w-24">Fix:</span>
                              <span className="text-primary">{item.fix}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card className="md:col-span-2">
                  <CardHeader>
                    <CardTitle>Table Skeleton (Loading)</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="pl-table-region">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Date</TableHead>
                            <TableHead>Supplier</TableHead>
                            <TableHead className="text-right">Amount</TableHead>
                            <TableHead>Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {[...Array(5)].map((_, i) => (
                            <TableRow key={i}>
                              <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                              <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                              <TableCell className="text-right"><Skeleton className="h-4 w-20" /></TableCell>
                              <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </main>
    </div>
  );
}

export { FixturesGalleryClient as FixturesGallery };