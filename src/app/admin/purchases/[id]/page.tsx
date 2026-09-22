"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/lib/auth-client";
import { formatAud, formatDateLabel } from "@/lib/format";
import { BackLink } from "@/components/admin/back-link";
import { AdminDetailHeader } from "@/components/admin/detail-header";
import { AdminEmptyState } from "@/components/admin/empty-state";
import { ErrorState } from "@/components/admin/error-state";
import { PageSkeleton } from "@/components/admin/loading-skeleton";
import { AdminSummaryCard } from "@/components/admin/summary-card";
import {
  SortableTableHead,
  useTableSort,
} from "@/components/admin/sortable-table-head";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { sortItems } from "@/lib/table-sort";
import { InvoiceVerificationPanel, type BatchVerificationData } from "@/components/admin/purchases/invoice-verification-panel";

interface BatchDetailLine {
  id: string;
  quantityAP: number;
  unit: string;
  totalCost: number;
  baseQuantity: number;
  baseUnitCost: number;
  invoiceUnit: string | null;
  invoiceUnitCost: number | null;
  ingredient: {
    name: string;
    baseUnit: string;
    currentPriceAP: number | string;
    isActive: boolean;
  };
}

interface UnmatchedCandidate {
  ingredientName: string;
  score: number;
  method: string;
}

interface UnmatchedLine {
  name: string;
  cleanedName?: string;
  reason: string;
  candidates?: UnmatchedCandidate[];
  rawItem?: {
    Quantity?: number;
    ReceiveQuantity?: number;
    Total?: number;
    ItemMeasureTypeName?: string;
  };
}

interface VerificationEvent {
  id: string;
  kind: "VERIFIED" | "REVOKED" | "INVALIDATED_AUTO";
  actor: string;
  reason: string | null;
  evidenceSnapshot: {
    fileHash?: string | null;
    invoiceRef?: string | null;
    invoiceDate?: string;
    supplierName?: string | null;
    lineCount?: number;
    totalCostAud?: number;
    lines?: Array<{
      ingredientId: string;
      ingredientName: string;
      baseUnit: string;
      quantityAP: string;
      unit: string;
      totalCost: string;
      invoiceUnit: string | null;
      invoiceUnitCost: string | null;
      baseQuantity: string;
      baseUnitCost: string;
    }>;
  } | null;
  createdAt: string;
}

interface BatchDetail {
  id: string;
  invoiceDate: string;
  invoiceRef: string | null;
  importedAt: string;
  verifiedAt: string | null;
  verifiedBy: string | null;
  fileHash: string | null;
  supplier: { name: string; leadTimeDays: number };
  lines: BatchDetailLine[];
  unmatchedLines: UnmatchedLine[] | null;
  reportWindow: {
    id: string;
    weekStart: string;
    weekEnd: string;
    status: string;
  } | null;
  verificationEvents: VerificationEvent[];
}

// rerender-memo-with-default-value: hoist non-primitive defaults
const EMPTY_LINES: BatchDetailLine[] = [];
const EMPTY_UNMATCHED: UnmatchedLine[] = [];

type TrackedLineSortKey =
  | "ingredient"
  | "qty"
  | "unit"
  | "unitCost"
  | "baseQty"
  | "baseUnitCost"
  | "liveAp"
  | "total";

type UnmatchedLineSortKey = "item" | "reason";

function formatSignedPct(value: number) {
  return `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;
}

export default function PurchaseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const session = useSession();
  const [batch, setBatch] = useState<BatchDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reprocessing, setReprocessing] = useState(false);
  const trackedSort = useTableSort<TrackedLineSortKey>({
    key: "ingredient",
    direction: "asc",
  });
  const unmatchedSort = useTableSort<UnmatchedLineSortKey>({
    key: "item",
    direction: "asc",
  });

  const fetchBatch = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const r = await fetch(`/api/purchases/${id}`);
      if (r.status === 404) {
        setNotFound(true);
        return;
      }
      if (!r.ok) throw new Error("Failed to load");
      setBatch(await r.json());
      setNotFound(false);
    } catch {
      setLoadError("Could not load this invoice. Your purchase data was not changed.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (session.isPending || !session.data) return;
    fetchBatch();
  }, [session.isPending, session.data, fetchBatch]);

  async function handleReprocess() {
    setReprocessing(true);
    try {
      const r = await fetch(`/api/purchases/${id}/reprocess`, {
        method: "POST",
      });
      const data = await r.json();
      if (!r.ok) {
        toast.error(data.error ?? "Reprocess failed");
        return;
      }
      toast.success(
        `${data.linesCreated} item${data.linesCreated === 1 ? "" : "s"} matched` +
          (data.stillUnmatched > 0
            ? ` · ${data.stillUnmatched} still untracked`
            : ""),
      );
      await fetchBatch();
    } catch {
      toast.error("Reprocess failed");
    } finally {
      setReprocessing(false);
    }
  }

  // js-combine-iterations: compute total + rows in one pass
  const { rows, total } = useMemo(() => {
    const lines = batch?.lines ?? EMPTY_LINES;
    let sum = 0;
    const rows = lines.map((line) => {
      sum += Number(line.totalCost);
      const liveApNow = Number(line.ingredient.currentPriceAP);
      const baseUnitCost = Number(line.baseUnitCost);
      return {
        id: line.id,
        name: line.ingredient.name,
        qtyAP: Number(line.quantityAP),
        unit: line.unit,
        invoiceUnit: line.invoiceUnit,
        invoiceUnitCost:
          line.invoiceUnitCost !== null ? Number(line.invoiceUnitCost) : null,
        baseQty: Number(line.baseQuantity),
        baseUnit: line.ingredient.baseUnit,
        baseUnitCost,
        liveApNow,
        ingredientActive: line.ingredient.isActive,
        totalCost: Number(line.totalCost),
        priceDriftPct:
          liveApNow > 0 ? ((baseUnitCost - liveApNow) / liveApNow) * 100 : null,
      };
    });
    return {
      rows: rows.map((row) => ({
        ...row,
        sharePct: sum > 0 ? (row.totalCost / sum) * 100 : 0,
      })),
      total: sum,
    };
  }, [batch]);
  const sortedRows = useMemo(
    () =>
      sortItems(rows, trackedSort.sort, {
        ingredient: (row) => row.name,
        qty: (row) => row.qtyAP,
        unit: (row) => row.unit,
        unitCost: (row) => row.invoiceUnitCost,
        baseQty: (row) => row.baseQty,
        baseUnitCost: (row) => row.baseUnitCost,
        liveAp: (row) => row.liveApNow,
        total: (row) => row.totalCost,
      }),
    [rows, trackedSort.sort],
  );

  const unmatched = batch?.unmatchedLines ?? EMPTY_UNMATCHED;
  const sortedUnmatched = useMemo(
    () =>
      sortItems(unmatched, unmatchedSort.sort, {
        item: (item) => item.name,
        reason: (item) => item.reason,
      }),
    [unmatched, unmatchedSort.sort],
  );
  const capturedLineCount = rows.length + unmatched.length;
  const matchCoveragePct =
    capturedLineCount > 0 ? Math.round((rows.length / capturedLineCount) * 100) : 100;
  const unmatchedValue = useMemo(
    () =>
      unmatched.reduce((sum, item) => {
        const total =
          typeof item.rawItem?.Total === "number" ? item.rawItem.Total : 0;
        return sum + total;
      }, 0),
    [unmatched],
  );
  const topCostLine = useMemo(
    () =>
      rows.reduce<(typeof rows)[number] | null>(
        (top, row) => (top === null || row.totalCost > top.totalCost ? row : top),
        null,
      ),
    [rows],
  );
  const pricingWatchCount = useMemo(
    () =>
      rows.filter(
        (row) => row.priceDriftPct !== null && Math.abs(row.priceDriftPct) >= 10,
      ).length,
    [rows],
  );
  const inactiveTrackedCount = useMemo(
    () => rows.filter((row) => !row.ingredientActive).length,
    [rows],
  );

  // Transform batch data for InvoiceVerificationPanel (E03+B1)
  const verificationBatch = useMemo((): BatchVerificationData | null => {
    if (!batch) return null;
    return {
      id: batch.id,
      verifiedAt: batch.verifiedAt,
      verifiedBy: batch.verifiedBy,
      fileHash: batch.fileHash,
      invoiceRef: batch.invoiceRef,
      invoiceDate: batch.invoiceDate,
      supplier: batch.supplier,
      lines: batch.lines.map((line) => ({
        id: line.id,
        ingredientId: line.ingredient.name, // Using name as ID since ingredientId not in BatchDetailLine
        quantityAP: line.quantityAP,
        unit: line.unit,
        totalCost: line.totalCost,
        invoiceUnit: line.invoiceUnit,
        invoiceUnitCost: line.invoiceUnitCost,
        baseQuantity: line.baseQuantity,
        baseUnitCost: line.baseUnitCost,
        ingredient: {
          name: line.ingredient.name,
          baseUnit: line.ingredient.baseUnit,
          currentPriceAP: line.ingredient.currentPriceAP,
          isActive: line.ingredient.isActive,
        },
      })),
      verificationEvents: batch.verificationEvents.map((event) => ({
        ...event,
        evidenceSnapshot: event.evidenceSnapshot
          ? {
              fileHash: event.evidenceSnapshot.fileHash,
              invoiceRef: event.evidenceSnapshot.invoiceRef,
              invoiceDate: event.evidenceSnapshot.invoiceDate,
              supplierName: event.evidenceSnapshot.supplierName,
              lineCount: event.evidenceSnapshot.lineCount,
              totalCostAud: event.evidenceSnapshot.totalCostAud,
              lines: event.evidenceSnapshot.lines?.map((l) => ({
                ingredientId: l.ingredientId,
                ingredientName: l.ingredientName,
                baseUnit: l.baseUnit,
                quantityAP: l.quantityAP,
                unit: l.unit,
                totalCost: l.totalCost,
                invoiceUnit: l.invoiceUnit,
                invoiceUnitCost: l.invoiceUnitCost,
                baseQuantity: l.baseQuantity,
                baseUnitCost: l.baseUnitCost,
              })),
            }
          : null,
      })),
    };
  }, [batch]);

  if (loading) {
    return <PageSkeleton />;
  }

  if (notFound || !batch) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink href="/admin/purchases" label="Purchases" />
        {loadError ? (
          <ErrorState
            title="Invoice could not be loaded"
            description={loadError}
            dataSaved="unknown"
            action={{
              label: "Try again",
              onClick: () => {
                void fetchBatch();
              },
            }}
          />
        ) : (
          <AdminEmptyState
            icon={<Search />}
            title="Invoice not found"
            description="This purchase batch no longer exists or is not available for the current restaurant."
            reason="The invoice ID could not be loaded for this restaurant."
            impact="No purchase lines were changed."
            className="py-10"
          />
        )}
      </div>
    );
  }

  const invoiceDate = formatDateLabel(batch.invoiceDate);
  const importedAt = formatDateLabel(batch.importedAt);
  const reportWindowLabel = batch.reportWindow
    ? `${formatDateLabel(batch.reportWindow.weekStart)} – ${formatDateLabel(
        batch.reportWindow.weekEnd,
      )}`
    : "Not yet tied to a weekly report";
  const reportStatusLabel = batch.reportWindow
    ? batch.reportWindow.status === "SENT"
      ? "Locked in sent report"
      : `${batch.reportWindow.status.toLowerCase()} report window`
    : "Open invoice period";

  return (
    <div className="flex flex-col gap-6">
      <AdminDetailHeader
        backHref="/admin/purchases"
        backLabel="Purchases"
        title={batch.supplier.name}
        badge={
          batch.invoiceRef ? (
            <Badge variant="outline" className="font-mono">
              {batch.invoiceRef}
            </Badge>
          ) : null
        }
        meta={
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Invoice date:</span>{" "}
            {invoiceDate}
            <span className="mx-2 text-border">·</span>
            <span className="font-medium text-foreground">Imported:</span>{" "}
            {importedAt}
            <span className="mx-2 text-border">·</span>
            <span className="font-medium text-foreground">Lead time:</span>{" "}
            {batch.supplier.leadTimeDays}d
          </p>
        }
        trailing={
          <AdminSummaryCard
            title="Batch Snapshot"
            rows={[
              { label: "Lines tracked", value: rows.length },
              {
                label: "Unmatched lines",
                value: unmatched.length,
                valueClassName:
                  unmatched.length > 0 ? "text-(--tone-warning-foreground)" : undefined,
              },
              { label: "Coverage", value: `${matchCoveragePct}%` },
              {
                label: "Report period",
                value: batch.reportWindow ? batch.reportWindow.status : "Open",
                valueClassName:
                  batch.reportWindow?.status === "SENT"
                    ? "text-(--tone-warning-foreground)"
                    : undefined,
              },
              ...(inactiveTrackedCount > 0
                ? [
                    {
                      label: "Inactive inputs",
                      value: inactiveTrackedCount,
                      valueClassName: "text-muted-foreground",
                    },
                  ]
                : []),
]}
            footer={{ label: "Total (tracked)", value: formatAud(total) }}
            className="max-w-full sm:max-w-xs"
          />
        }
      />

      {/* Invoice Verification Panel (E03+B1) */}
      <InvoiceVerificationPanel
        batch={verificationBatch!}
        onVerify={fetchBatch}
        onRevoke={fetchBatch}
      />

      <div className="metric-strip lg:grid-cols-4">
        <div className="metric-tile metric-tile-primary">
          <p className="metric-label">Match coverage</p>
          <p className="metric-value">{matchCoveragePct}%</p>
          <p className="metric-meta">
            {rows.length} tracked of {capturedLineCount} captured invoice lines
          </p>
        </div>
        <div className="metric-tile">
          <p className="metric-label">Unmatched value</p>
          <p className="metric-value">
            {unmatchedValue > 0 ? formatAud(unmatchedValue) : "None"}
          </p>
          <p className="metric-meta">
            {unmatched.length > 0
              ? `${unmatched.length} line${unmatched.length === 1 ? "" : "s"} still sit outside live costing`
              : "every visible line is already represented in live costing"}
          </p>
        </div>
        <div className="metric-tile">
          <p className="metric-label">Largest driver</p>
          <p className="metric-value text-[1.4rem]">
            {topCostLine ? formatAud(topCostLine.totalCost) : "—"}
          </p>
          <p className="metric-meta">
            {topCostLine
              ? `${topCostLine.name} · ${topCostLine.sharePct.toFixed(1)}% of tracked value`
              : "waiting for tracked invoice lines"}
          </p>
        </div>
        <div className="metric-tile metric-tile-secondary">
          <p className="metric-label">Pricing watch</p>
          <p className="metric-value">{pricingWatchCount}</p>
          <p className="metric-meta">
            tracked line{pricingWatchCount === 1 ? "" : "s"} drifting more than
            10% from live AP now
          </p>
        </div>
      </div>

      <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
        <CardHeader>
          <CardTitle>Invoice Context</CardTitle>
          <CardDescription>
            Use the supplier cadence and report-period status to understand whether
            this batch is still open for correction or already locked into weekly
            reporting.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <div className="shell-card-muted px-4 py-4">
            <p className="metric-label">Supplier cadence</p>
            <p className="mt-2 text-base font-semibold tracking-[-0.03em] text-foreground">
              {batch.supplier.leadTimeDays} day{batch.supplier.leadTimeDays === 1 ? "" : "s"}
            </p>
            <p className="metric-meta">
              expected supplier lead time for this invoice source
            </p>
          </div>
          <div className="shell-card-muted px-4 py-4">
            <p className="metric-label">Report window</p>
            <p className="mt-2 text-base font-semibold tracking-[-0.03em] text-foreground">
              {reportWindowLabel}
            </p>
            <p className="metric-meta">{reportStatusLabel}</p>
          </div>
          <div className="shell-card-muted px-4 py-4">
            <p className="metric-label">Tracked average</p>
            <p className="mt-2 text-base font-semibold tracking-[-0.03em] text-foreground">
              {rows.length > 0 ? formatAud(total / rows.length) : "—"}
            </p>
            <p className="metric-meta">average value per tracked invoice line</p>
          </div>
          <div className="shell-card-muted px-4 py-4">
            <p className="metric-label">Reference</p>
            <p className="mt-2 text-base font-semibold tracking-[-0.03em] text-foreground">
              {batch.invoiceRef ?? "Not provided"}
            </p>
            <p className="metric-meta">
              supplier invoice handle used later for lookup and audit
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Tracked lines table */}
      <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
        <CardHeader>
          <CardTitle>Tracked Line Items</CardTitle>
          <CardDescription>
            Invoice quantities, normalized base-unit cost and current live AP
            comparison for every matched ingredient.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="table-shell-muted overflow-x-auto">
            <Table className="min-w-[920px]">
              <TableHeader>
                <TableRow>
                  <SortableTableHead
                    column="ingredient"
                    label="Ingredient"
                    sort={trackedSort.sort}
                    onSort={trackedSort.toggleSort}
                  >
                    Ingredient
                  </SortableTableHead>
                  <SortableTableHead
                    column="qty"
                    label="Invoice quantity"
                    sort={trackedSort.sort}
                    onSort={trackedSort.toggleSort}
                    align="right"
                    className="hidden md:table-cell"
                  >
                    Invoice qty
                  </SortableTableHead>
                  <SortableTableHead
                    column="unit"
                    label="Invoice unit"
                    sort={trackedSort.sort}
                    onSort={trackedSort.toggleSort}
                    className="hidden md:table-cell"
                  >
                    Invoice unit
                  </SortableTableHead>
                  <SortableTableHead
                    column="unitCost"
                    label="Unit Cost"
                    sort={trackedSort.sort}
                    onSort={trackedSort.toggleSort}
                    align="right"
                    className="hidden lg:table-cell"
                  >
                    Unit Cost
                  </SortableTableHead>
                  <SortableTableHead
                    column="baseQty"
                    label="Base Quantity"
                    sort={trackedSort.sort}
                    onSort={trackedSort.toggleSort}
                    align="right"
                    className="hidden lg:table-cell"
                  >
                    Base Qty
                  </SortableTableHead>
                  <SortableTableHead
                    column="baseUnitCost"
                    label="Cost per Base Unit"
                    sort={trackedSort.sort}
                    onSort={trackedSort.toggleSort}
                    align="right"
                    className="hidden lg:table-cell"
                  >
                    Cost / Base
                  </SortableTableHead>
                  <SortableTableHead
                    column="liveAp"
                    label="Live AP now"
                    sort={trackedSort.sort}
                    onSort={trackedSort.toggleSort}
                    align="right"
                    className="hidden xl:table-cell"
                  >
                    Live AP
                  </SortableTableHead>
                  <SortableTableHead
                    column="total"
                    label="Total"
                    sort={trackedSort.sort}
                    onSort={trackedSort.toggleSort}
                    align="right"
                  >
                    Total
                  </SortableTableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedRows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium">
                      <div className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span>{row.name}</span>
                          {!row.ingredientActive ? (
                            <Badge
                              variant="outline"
                              className="text-[0.62rem] uppercase"
                            >
                              inactive
                            </Badge>
                          ) : null}
                        </div>
                        <div className="flex flex-col gap-0.5 text-xs text-muted-foreground md:hidden">
                          <span>
                            {row.qtyAP.toLocaleString("en-AU", {
                              maximumFractionDigits: 3,
                            })}{" "}
                            {row.invoiceUnit ?? row.unit}
                          </span>
                          <span>
                            Base:{" "}
                            {row.baseQty.toLocaleString("en-AU", {
                              maximumFractionDigits: 3,
                            })}{" "}
                            {row.baseUnit}
                          </span>
                          <span>
                            Live AP: {formatAud(row.liveApNow)}/
                            {row.baseUnit.toLowerCase()}
                          </span>
                        </div>
                        <div className="hidden flex-col gap-0.5 text-xs text-muted-foreground md:flex lg:hidden">
                          <span>
                            Unit cost:{" "}
                            {row.invoiceUnitCost !== null
                              ? formatAud(row.invoiceUnitCost)
                              : "—"}
                          </span>
                          <span>
                            Cost / {row.baseUnit}: {formatAud(row.baseUnitCost)}
                          </span>
                          <span>Share: {row.sharePct.toFixed(1)}% of tracked</span>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">
                      {row.qtyAP.toLocaleString("en-AU", {
                        maximumFractionDigits: 3,
                      })}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <div className="flex flex-col gap-1">
                        <Badge
                          variant="secondary"
                          className="w-fit font-mono text-xs"
                        >
                          {row.invoiceUnit ?? row.unit}
                        </Badge>
                        {row.invoiceUnit &&
                        row.invoiceUnit.toUpperCase() !== row.unit ? (
                          <span className="text-xs text-muted-foreground">
                            normalized as {row.unit}
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums text-muted-foreground lg:table-cell">
                      {row.invoiceUnitCost !== null
                        ? formatAud(row.invoiceUnitCost)
                        : "—"}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums text-muted-foreground lg:table-cell">
                      {row.baseQty.toLocaleString("en-AU", {
                        maximumFractionDigits: 3,
                      })}{" "}
                      <span className="text-xs">{row.baseUnit}</span>
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums text-xs text-muted-foreground lg:table-cell">
                      {formatAud(row.baseUnitCost)}/{row.baseUnit}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums text-muted-foreground xl:table-cell">
                      <div className="flex flex-col gap-0.5">
                        <span>
                          {formatAud(row.liveApNow)}/{row.baseUnit}
                        </span>
                        <span className="text-[0.72rem] text-muted-foreground/70">
                          {row.priceDriftPct === null
                            ? "No live baseline"
                            : Math.abs(row.priceDriftPct) < 2
                              ? "Aligned with live AP"
                              : `${formatSignedPct(row.priceDriftPct)} vs live`}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">
                      <div className="flex flex-col gap-0.5">
                        <span>{formatAud(row.totalCost)}</span>
                        <span className="text-[0.72rem] font-normal text-muted-foreground">
                          {row.sharePct.toFixed(1)}% of tracked
                        </span>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Untracked items */}
      {unmatched.length > 0 ? (
        <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
          <CardHeader>
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col gap-1.5">
                <CardTitle className="text-muted-foreground">
                  Untracked Items
                </CardTitle>
                <CardDescription>
                  Items that could not be matched. Resolve them to protect{" "}
                  {formatAud(unmatchedValue)} of invoice value from staying outside
                  live AP costing.
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={reprocessing}
                onClick={handleReprocess}
              >
                <RefreshCw
                  data-icon="inline-start"
                  className={reprocessing ? "animate-spin" : undefined}
                />
                {reprocessing ? "Reprocessing…" : "Reprocess"}
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-md border border-dashed">
              <Table className="min-w-[720px]">
                <TableHeader>
                  <TableRow>
                    <SortableTableHead
                      column="item"
                      label="Invoice Item"
                      sort={unmatchedSort.sort}
                      onSort={unmatchedSort.toggleSort}
                    >
                      Invoice Item
                    </SortableTableHead>
                    <TableHead className="hidden lg:table-cell">
                      Raw line
                    </TableHead>
                    <SortableTableHead
                      column="reason"
                      label="Reason"
                      sort={unmatchedSort.sort}
                      onSort={unmatchedSort.toggleSort}
                    >
                      Reason
                    </SortableTableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedUnmatched.map((item, i) => (
                    <TableRow
                      key={`${item.name}-${item.reason}-${i}`}
                      className="text-muted-foreground"
                    >
                      <TableCell className="font-medium">
                        <div className="flex flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span>{item.name}</span>
                            {item.candidates?.length ? (
                              <Badge
                                variant="outline"
                                className="text-[0.62rem] uppercase"
                              >
                                {item.candidates.length} candidates
                              </Badge>
                            ) : null}
                          </div>
                          {item.cleanedName &&
                          item.cleanedName !== item.name ? (
                            <span className="block text-xs text-muted-foreground/60">
                              cleaned: {item.cleanedName}
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="hidden text-xs text-muted-foreground lg:table-cell">
                        {item.rawItem ? (
                          <div className="flex flex-col gap-0.5">
                            <span>
                              {(
                                item.rawItem.ReceiveQuantity ??
                                item.rawItem.Quantity ??
                                0
                              ).toLocaleString("en-AU", {
                                maximumFractionDigits: 3,
                              })}{" "}
                              {item.rawItem.ItemMeasureTypeName ?? "unit"}
                            </span>
                            {typeof item.rawItem.Total === "number" ? (
                              <span>{formatAud(item.rawItem.Total)}</span>
                            ) : null}
                          </div>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        {item.reason}
                        {item.candidates && item.candidates.length > 0 ? (
                          <ul className="mt-1.5 flex flex-col gap-0.5">
                            {item.candidates.map((c, j) => (
                              <li key={j} className="text-muted-foreground/70">
                                {c.ingredientName}{" "}
                                <span className="text-muted-foreground/50">
                                  (score {c.score}, {c.method})
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
