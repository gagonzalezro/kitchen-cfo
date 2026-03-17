"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/lib/auth-client";
import { formatAud } from "@/lib/format";
import { BackLink } from "@/components/admin/back-link";
import { AdminDetailHeader } from "@/components/admin/detail-header";
import { AdminEmptyState } from "@/components/admin/empty-state";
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
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { sortItems } from "@/lib/table-sort";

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

interface BatchDetail {
  id: string;
  invoiceDate: string;
  invoiceRef: string | null;
  importedAt: string;
  supplier: { name: string };
  lines: BatchDetailLine[];
  unmatchedLines: UnmatchedLine[] | null;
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

export default function PurchaseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const session = useSession();
  const [batch, setBatch] = useState<BatchDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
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
    try {
      const r = await fetch(`/api/purchases/${id}`);
      if (r.status === 404) {
        setNotFound(true);
        return;
      }
      if (!r.ok) throw new Error("Failed to load");
      setBatch(await r.json());
    } catch {
      setNotFound(true);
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
        baseUnitCost: Number(line.baseUnitCost),
        liveApNow: Number(line.ingredient.currentPriceAP),
        ingredientActive: line.ingredient.isActive,
        totalCost: Number(line.totalCost),
      };
    });
    return { rows, total: sum };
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

  if (loading) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-5 w-32" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-48" />
        </div>
        <Skeleton className="h-64 w-full" />
        <div className="flex justify-end">
          <Skeleton className="h-36 w-72" />
        </div>
      </div>
    );
  }

  if (notFound || !batch) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink href="/admin/purchases" label="Purchases" />
        <AdminEmptyState
          icon={<Search />}
          title="Invoice not found"
          description="This purchase batch no longer exists or is not available for the current restaurant."
          className="py-10"
        />
      </div>
    );
  }

  const invoiceDate = new Date(batch.invoiceDate).toLocaleDateString("en-AU", {
    dateStyle: "long",
  });
  const importedAt = new Date(batch.importedAt).toLocaleDateString("en-AU", {
    dateStyle: "medium",
  });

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
          </p>
        }
        trailing={
          <AdminSummaryCard
            title="Pricing Summary"
            rows={[
              { label: "Tracked total", value: formatAud(total) },
              { label: "Lines tracked", value: rows.length },
              ...(unmatched.length > 0
                ? [
                    {
                      label: "Lines untracked",
                      value: unmatched.length,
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

      {/* Tracked lines table */}
      <Card className="rounded-2xl border-border/50 shadow-none">
        <CardHeader>
          <CardTitle>Tracked Line Items</CardTitle>
          <CardDescription>
            Invoice quantities and costs as normalized by the purchase engine.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border">
            <Table>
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
                      {formatAud(row.liveApNow)}/{row.baseUnit}
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">
                      {formatAud(row.totalCost)}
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
        <Card className="rounded-2xl border-border/50 shadow-none">
          <CardHeader>
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col gap-1.5">
                <CardTitle className="text-muted-foreground">
                  Untracked Items
                </CardTitle>
                <CardDescription>
                  Items that could not be matched. Add ingredients or
                  conversions, then reprocess.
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
            <div className="rounded-md border border-dashed">
              <Table>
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
