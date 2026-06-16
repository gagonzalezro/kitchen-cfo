"use client";

import {
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  AlertCircle,
  Camera,
  ChevronsUpDown,
  CheckCircle2,
  Eye,
  FileJson,
  Loader2,
  Plus,
  Receipt,
  TrendingUp,
  Trash2,
  UploadCloud,
} from "lucide-react";
import Link from "next/link";
import { useSession } from "@/lib/auth-client";
import { formatAud, formatDateLabel } from "@/lib/format";
import { useViewParams } from "@/lib/use-view-params";
import { AdminEmptyState } from "@/components/admin/empty-state";
import { AdminHistoryPreviewDialog } from "@/components/admin/history-preview-dialog";
import { AdminPageHeader } from "@/components/admin/page-header";
import {
  AdminReadinessCard,
  type ReadinessCheck,
  type ReadinessRow,
} from "@/components/admin/readiness-card";
import { AdminRailNote } from "@/components/admin/rail-note";
import { AdminSavedViews } from "@/components/admin/saved-views";
import { FileDropzone } from "@/components/admin/file-dropzone";
import { AdminSummaryCard } from "@/components/admin/summary-card";
import { AdminTableCellStack } from "@/components/admin/table-cell-stack";
import {
  SearchableSelect,
  type SearchableSelectOption,
} from "@/components/admin/searchable-select";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { TableSkeleton } from "@/components/admin/table-skeleton";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { ErrorState } from "@/components/admin/error-state";
import { ImportReviewPanel } from "@/components/admin/import-review-panel";
import { TableToolbar } from "@/components/admin/table-toolbar";
import {
  TablePagination,
  useTablePagination,
} from "@/components/admin/table-pagination";
import {
  SortableTableHead,
  useTableSort,
} from "@/components/admin/sortable-table-head";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { sortItems } from "@/lib/table-sort";
import { cn } from "@/lib/utils";

interface Ingredient {
  id: string;
  name: string;
  baseUnit: string;
}

interface Supplier {
  id: string;
  name: string;
}

interface PurchaseBatch {
  id: string;
  invoiceDate: string;
  invoiceRef: string | null;
  importedAt: string;
  supplier: { name: string; leadTimeDays: number };
  _count: { lines: number };
  totalCost: number;
  invoiceTotal: number;
  unmatchedCount: number;
  unmatchedValue: number;
  capturedLineCount: number;
  matchCoveragePct: number;
}

interface PurchaseLine {
  ingredientId: string;
  quantityAP: number;
  unit: string;
  totalCost: number;
}

interface PurchaseBatchDetail {
  id: string;
  invoiceDate: string;
  invoiceRef: string | null;
  importedAt: string;
  supplier: { name: string };
  unmatchedLines:
    | Array<{
        name: string;
        reason: string;
        rawItem?: { Total?: number };
      }>
    | null;
  lines: Array<{
    id: string;
    quantityAP: number;
    unit: string;
    totalCost: number;
    ingredient: { name: string; baseUnit: string };
  }>;
}

interface PurchaseUploadValidation {
  ok: boolean;
  supplier?: string;
  supplierExists?: boolean;
  invoiceDate?: string;
  invoiceRef?: string | null;
  totalItems?: number;
  matchedLines?: number;
  unmatchedItems?: Array<{ name: string; reason: string }>;
  matchSummary?: {
    high: number;
    medium: number;
    ambiguous: number;
    unmatched: number;
  };
  duplicateBatch?: { id: string; importedAt: string } | null;
  error?: string;
}

const UNITS = ["KG", "G", "L", "ML", "EACH"];

type PurchaseBatchSortKey =
  | "invoiceDate"
  | "supplier"
  | "reference"
  | "lines"
  | "total"
  | "importedAt";

type PurchaseView = "all" | "recent" | "missingRef";
type ManualLineDiagnostic = {
  index: number;
  isComplete: boolean;
  issues: string[];
  ingredientName: string | null;
  ingredientUnit: string | null;
};

const RECENT_PURCHASE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

function formatPurchaseDate(value: string) {
  return formatDateLabel(value);
}

function formatIssueList(issues: string[]) {
  if (issues.length <= 1) return issues[0] ?? "";
  if (issues.length === 2) return `${issues[0]} and ${issues[1]}`;
  return `${issues.slice(0, -1).join(", ")}, and ${issues.at(-1)}`;
}

type ManualPurchaseLineEditorProps = {
  index: number;
  line: PurchaseLine;
  diagnostic: ManualLineDiagnostic;
  ingredientOptions: SearchableSelectOption[];
  canRemove: boolean;
  onUpdateLine: (
    index: number,
    field: keyof PurchaseLine,
    value: string | number,
  ) => void;
  onRemove: (index: number) => void;
};

function ManualPurchaseLineEditor({
  index,
  line,
  diagnostic,
  ingredientOptions,
  canRemove,
  onUpdateLine,
  onRemove,
}: ManualPurchaseLineEditorProps) {
  const isInvalid = !diagnostic.isComplete;

  return (
    <Card
      className={cn(
        "rounded-xl border shadow-none transition-[border-color,background-color,transform] duration-200 motion-safe:hover:-translate-y-px",
        isInvalid
          ? "border-destructive/30 bg-destructive/5"
          : "border-border/50 bg-background/38",
      )}
    >
      <CardContent className="flex flex-col gap-5 px-5 py-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="eyebrow">Invoice line {index + 1}</p>
            <p className="mt-2 text-[1.08rem] font-semibold tracking-[-0.03em] text-foreground">
              {diagnostic.ingredientName ?? "Select the purchased ingredient"}
            </p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              {diagnostic.ingredientUnit
                ? `Captured values will normalize into ${diagnostic.ingredientUnit} base-unit AP costing.`
                : "Capture the purchased ingredient, quantity and line total exactly as they appear on the invoice."}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Badge
              variant={isInvalid ? "outline" : "secondary"}
              className="h-auto rounded-full px-2.5 py-0.5 text-[0.68rem]"
            >
              {isInvalid ? "Needs input" : "Ready"}
            </Badge>
            <Button
              variant="ghost"
              size="icon-sm"
              className="rounded-full text-muted-foreground hover:text-foreground"
              onClick={() => onRemove(index)}
              disabled={!canRemove}
              aria-label={`Remove purchase line ${index + 1}`}
            >
              <Trash2 />
            </Button>
          </div>
        </div>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
          <div className="flex flex-col gap-1.5">
            <Label>Ingredient</Label>
            <SearchableSelect
              value={line.ingredientId || undefined}
              onValueChange={(value) =>
                onUpdateLine(index, "ingredientId", value)
              }
              options={ingredientOptions}
              placeholder="Search ingredient"
              searchPlaceholder="Type ingredient name..."
              emptyText="No ingredient found."
              ariaLabel={`Select ingredient for invoice line ${index + 1}`}
              className="h-11 rounded-[1rem] border-border/55 bg-background/42 px-(--control-inline-padding) font-normal shadow-none transition-[border-color,background-color,transform] duration-200 hover:bg-background/52"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_6rem_8.5rem]">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`purchase-line-qty-${index}`}>Quantity</Label>
              <Input
                id={`purchase-line-qty-${index}`}
                type="number"
                inputMode="decimal"
                step="0.01"
                min={0}
                placeholder="Quantity"
                value={line.quantityAP}
                onChange={(event) =>
                  onUpdateLine(index, "quantityAP", Number(event.target.value))
                }
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label>Unit</Label>
              <Select
                value={line.unit}
                onValueChange={(value) => onUpdateLine(index, "unit", value)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {UNITS.map((unit) => (
                      <SelectItem key={unit} value={unit}>
                        {unit}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`purchase-line-total-${index}`}>
                Total line cost
              </Label>
              <Input
                id={`purchase-line-total-${index}`}
                type="number"
                inputMode="decimal"
                step="0.01"
                min={0}
                placeholder="Total AUD"
                value={line.totalCost}
                onChange={(event) =>
                  onUpdateLine(index, "totalCost", Number(event.target.value))
                }
              />
            </div>
          </div>
        </div>

        <Separator className="bg-border/55" />

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-sm font-medium tracking-[-0.01em] text-foreground">
              {isInvalid ? "Still missing" : "Normalization status"}
            </p>
            <p className="text-sm leading-6 text-muted-foreground">
              {isInvalid
                ? `Finish ${formatIssueList(diagnostic.issues)} before this line is saved into live AP pricing.`
                : "This line is complete and ready to normalize into live ingredient pricing when you save the batch."}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {isInvalid ? (
              diagnostic.issues.map((issue) => (
                <Badge
                  key={`${index}-${issue}`}
                  variant="outline"
                  className="h-auto rounded-full px-2.5 py-0.5 text-[0.68rem]"
                >
                  {issue}
                </Badge>
              ))
            ) : (
              <Badge
                variant="secondary"
                className="h-auto rounded-full px-2.5 py-0.5 text-[0.68rem]"
              >
                Ready for save
              </Badge>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function PurchasesPageContent() {
  const session = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [batches, setBatches] = useState<PurchaseBatch[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [supplierId, setSupplierId] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [invoiceRef, setInvoiceRef] = useState("");
  const [lines, setLines] = useState<PurchaseLine[]>([
    { ingredientId: "", quantityAP: 0, unit: "KG", totalCost: 0 },
  ]);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(
    null,
  );
  const [previewBatchId, setPreviewBatchId] = useState<string | null>(null);
  const [previewBatch, setPreviewBatch] = useState<PurchaseBatchDetail | null>(
    null,
  );
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Invoice JSON upload state
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const [validatingUpload, setValidatingUpload] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<{
    ok: boolean;
    linesCreated?: number;
    linesSkipped?: number;
    totalCost?: number;
    supplier?: string;
    invoiceRef?: string | null;
    unmatchedItems?: Array<{ name: string; reason: string }>;
    error?: string;
    message?: string;
    existingBatchId?: string;
  } | null>(null);
  const [uploadValidation, setUploadValidation] =
    useState<PurchaseUploadValidation | null>(null);
  const [replacing, setReplacing] = useState(false);
  const { sort, toggleSort } = useTableSort<PurchaseBatchSortKey>({
    key: "invoiceDate",
    direction: "desc",
  });
  const rawView = searchParams.get("view");
  const view: PurchaseView =
    rawView === "recent" || rawView === "missingRef" ? rawView : "all";
  const search = searchParams.get("q") ?? "";
  const deferredSearch = useDeferredValue(search);

  const refresh = useCallback(async () => {
    const [batchRes, ingredientRes, supplierRes] = await Promise.all([
      fetch("/api/purchases"),
      fetch("/api/ingredients"),
      fetch("/api/suppliers"),
    ]);
    if (batchRes.ok) setBatches(await batchRes.json());
    if (ingredientRes.ok) setIngredients(await ingredientRes.json());
    if (supplierRes.ok) setSuppliers(await supplierRes.json());
  }, []);

  useEffect(() => {
    if (session.isPending || !session.data) return;

    let cancelled = false;

    async function loadInitial() {
      const [batchRes, ingredientRes, supplierRes] = await Promise.all([
        fetch("/api/purchases"),
        fetch("/api/ingredients"),
        fetch("/api/suppliers"),
      ]);

      const [batchData, ingredientData, supplierData] = await Promise.all([
        batchRes.ok ? batchRes.json() : Promise.resolve(null),
        ingredientRes.ok ? ingredientRes.json() : Promise.resolve(null),
        supplierRes.ok ? supplierRes.json() : Promise.resolve(null),
      ]);

      if (cancelled) return;

      if (batchData) {
        setBatches(batchData);
      }

      if (ingredientData) {
        setIngredients(ingredientData);
      }

      if (supplierData) {
        setSuppliers(supplierData);
      }

      setLoading(false);
    }

    void loadInitial();

    return () => {
      cancelled = true;
    };
  }, [session.isPending, session.data]);

  useEffect(() => {
    if (!previewBatchId) return;

    let cancelled = false;

    async function loadPreview() {
      setPreviewLoading(true);
      setPreviewError(null);
      setPreviewBatch(null);

      try {
        const res = await fetch(`/api/purchases/${previewBatchId}`);
        if (!res.ok) {
          throw new Error("Could not load this invoice preview.");
        }

        const data = (await res.json()) as PurchaseBatchDetail;

        if (cancelled) return;

        setPreviewBatch(data);
      } catch (error) {
        if (cancelled) return;

        setPreviewError(
          error instanceof Error
            ? error.message
            : "Could not load this invoice preview.",
        );
      } finally {
        if (!cancelled) {
          setPreviewLoading(false);
        }
      }
    }

    void loadPreview();

    return () => {
      cancelled = true;
    };
  }, [previewBatchId]);

  async function handleSubmit() {
    setSaving(true);
    setResult(null);
    const res = await fetch("/api/purchases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ supplierId, invoiceDate, invoiceRef, lines }),
    });

    const data = await res.json();

    if (res.ok || res.status === 201) {
      setResult({
        ok: true,
        message: `Batch created · ${data.linesCreated} lines · ${formatAud(Number(data.totalCost))}`,
      });
      setSupplierId("");
      setInvoiceDate("");
      setInvoiceRef("");
      setLines([{ ingredientId: "", quantityAP: 0, unit: "KG", totalCost: 0 }]);
      void refresh();
    } else {
      setResult({ ok: false, message: data.error ?? "Save failed" });
    }

    setSaving(false);
  }

  async function handleDelete(batchId: string) {
    setDeleting(batchId);
    const res = await fetch(`/api/purchases/${batchId}`, { method: "DELETE" });
    if (res.ok) {
      setBatches((prev) => prev.filter((b) => b.id !== batchId));
      toast.success("Batch deleted");
    } else {
      const data = await res.json().catch(() => ({ error: "Delete failed" }));
      toast.error(data.error ?? "Delete failed");
    }
    setDeleting(null);
  }

  async function handleInvoiceUpload() {
    if (!invoiceFile) return;
    setUploading(true);
    setUploadResult(null);

    const formData = new FormData();
    formData.append("file", invoiceFile);

    try {
      const res = await fetch("/api/purchases/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res
        .json()
        .catch(() => ({ error: `Server error (${res.status})` }));

      if (res.status === 409) {
        setUploadResult({
          ok: false,
          error: data.message ?? "Duplicate file",
          existingBatchId: data.existingBatchId,
        });
      } else if (res.ok || res.status === 201) {
        setUploadResult({ ok: true, ...data });
        setUploadValidation(null);
        setInvoiceFile(null);
        void refresh();
      } else {
        setUploadResult({ ok: false, error: data.error ?? "Upload failed" });
      }
    } catch {
      setUploadResult({ ok: false, error: "Network error" });
    }

    setUploading(false);
  }

  async function handleInvoiceValidate() {
    if (!invoiceFile) return;
    setValidatingUpload(true);
    setUploadValidation(null);

    const formData = new FormData();
    formData.append("file", invoiceFile);

    try {
      const res = await fetch("/api/purchases/upload/validate", {
        method: "POST",
        body: formData,
      });
      const data = await res
        .json()
        .catch(() => ({ error: `Server error (${res.status})` }));

      if (res.ok) {
        setUploadValidation({ ok: true, ...data });
      } else {
        setUploadValidation({ ok: false, ...data });
      }
    } catch {
      setUploadValidation({ ok: false, error: "Network error" });
    } finally {
      setValidatingUpload(false);
    }
  }

  async function handleReplace() {
    if (!uploadResult?.existingBatchId || !invoiceFile) return;
    setReplacing(true);

    const delRes = await fetch(
      `/api/purchases/${uploadResult.existingBatchId}`,
      {
        method: "DELETE",
      },
    );
    if (!delRes.ok) {
      const err = await delRes.json().catch(() => ({ error: "Delete failed" }));
      setUploadResult({
        ok: false,
        error: err.error ?? "Could not delete existing batch",
      });
      setReplacing(false);
      return;
    }

    // Remove from local list
    setBatches((prev) =>
      prev.filter((b) => b.id !== uploadResult.existingBatchId),
    );
    setUploadResult(null);
    setReplacing(false);

    // Retry upload
    await handleInvoiceUpload();
  }

  function handlePreviewChange(open: boolean) {
    if (open) return;
    setPreviewBatchId(null);
    setPreviewBatch(null);
    setPreviewError(null);
  }

  function openPreview(batchId: string) {
    setPreviewBatch(null);
    setPreviewError(null);
    setPreviewBatchId(batchId);
  }

  function updateLine(
    index: number,
    field: keyof PurchaseLine,
    value: string | number,
  ) {
    setLines((current) =>
      current.map((line, itemIndex) =>
        itemIndex === index ? { ...line, [field]: value } : line,
      ),
    );
  }

  const filteredBatches = useMemo(() => {
    const recentCutoff = Date.now() - RECENT_PURCHASE_WINDOW_MS;
    let result = batches;

    if (view === "recent") {
      result = result.filter(
        (batch) => new Date(batch.invoiceDate).getTime() >= recentCutoff,
      );
    } else if (view === "missingRef") {
      result = result.filter((batch) => !(batch.invoiceRef ?? "").trim());
    }

    if (deferredSearch.trim()) {
      const q = deferredSearch.toLowerCase();
      result = result.filter(
        (b) =>
          b.supplier.name.toLowerCase().includes(q) ||
          (b.invoiceRef ?? "").toLowerCase().includes(q),
      );
    }

    return result;
  }, [batches, view, deferredSearch]);
  const sortedBatches = useMemo(
    () =>
      sortItems(filteredBatches, sort, {
        invoiceDate: (batch) => new Date(batch.invoiceDate),
        supplier: (batch) => batch.supplier.name,
        reference: (batch) => batch.invoiceRef,
        lines: (batch) => batch._count.lines,
        total: (batch) => batch.totalCost,
        importedAt: (batch) => new Date(batch.importedAt),
      }),
    [filteredBatches, sort],
  );
  const batchesPagination = useTablePagination(sortedBatches);

  const draftTotal = lines.reduce(
    (sum, line) => sum + Number(line.totalCost || 0),
    0,
  );
  const recentSpend = useMemo(() => {
    const recentCutoff = Date.now() - RECENT_PURCHASE_WINDOW_MS;
    return batches
      .filter((batch) => new Date(batch.invoiceDate).getTime() >= recentCutoff)
      .reduce((sum, batch) => sum + batch.invoiceTotal, 0);
  }, [batches]);
  const batchesWithGaps = useMemo(
    () => batches.filter((batch) => batch.unmatchedCount > 0).length,
    [batches],
  );
  const ingredientNamesById = useMemo(
    () =>
      new Map(
        ingredients.map((ingredient) => [ingredient.id, ingredient.name]),
      ),
    [ingredients],
  );
  const ingredientUnitsById = useMemo(
    () =>
      new Map(
        ingredients.map((ingredient) => [ingredient.id, ingredient.baseUnit]),
      ),
    [ingredients],
  );
  const ingredientOptions = useMemo<SearchableSelectOption[]>(
    () =>
      ingredients.map((ingredient) => ({
        value: ingredient.id,
        label: ingredient.name,
        searchText: `${ingredient.name} ${ingredient.baseUnit}`,
      })),
    [ingredients],
  );
  const supplierNamesById = useMemo(
    () => new Map(suppliers.map((supplier) => [supplier.id, supplier.name])),
    [suppliers],
  );
  const manualLineDiagnostics = useMemo(
    () =>
      lines.map((line, index) => {
        const issues: string[] = [];

        if (!line.ingredientId) {
          issues.push("Select ingredient");
        }

        if (Number(line.quantityAP) <= 0) {
          issues.push("Enter quantity");
        }

        if (Number(line.totalCost) <= 0) {
          issues.push("Enter total cost");
        }

        return {
          index,
          isComplete: issues.length === 0,
          issues,
          ingredientName: ingredientNamesById.get(line.ingredientId) ?? null,
          ingredientUnit: ingredientUnitsById.get(line.ingredientId) ?? null,
        };
      }),
    [lines, ingredientNamesById, ingredientUnitsById],
  );
  const completeManualLines = manualLineDiagnostics.filter(
    (line) => line.isComplete,
  ).length;
  const incompleteManualLines =
    manualLineDiagnostics.length - completeManualLines;
  const missingReference = !(invoiceRef ?? "").trim();
  const manualEntryReady =
    Boolean(supplierId) &&
    Boolean(invoiceDate) &&
    completeManualLines > 0 &&
    incompleteManualLines === 0;
  const selectedSupplierName = supplierId
    ? (supplierNamesById.get(supplierId) ?? "Selected supplier")
    : "Not assigned yet";
  const formattedDraftInvoiceDate = invoiceDate
    ? formatPurchaseDate(invoiceDate)
    : "Not dated yet";
  const viewOptions = useMemo(() => {
    const recentCutoff = Date.now() - RECENT_PURCHASE_WINDOW_MS;
    const recentCount = batches.filter(
      (batch) => new Date(batch.invoiceDate).getTime() >= recentCutoff,
    ).length;
    const missingRefCount = batches.filter(
      (batch) => !(batch.invoiceRef ?? "").trim(),
    ).length;

    return [
      {
        value: "all" as const,
        label: "All invoices",
        description: "Everything already imported into purchase history.",
        count: batches.length,
      },
      {
        value: "recent" as const,
        label: "Last 30 days",
        description:
          "The freshest invoice activity for current AP price review.",
        count: recentCount,
      },
      {
        value: "missingRef" as const,
        label: "Missing ref",
        description:
          "Invoices that should be reviewed for reference completeness.",
        count: missingRefCount,
      },
    ];
  }, [batches]);

  const updateViewParams = useViewParams<PurchaseView>({
    currentView: view,
    currentSearch: search,
    defaultView: "all",
    resetPage: batchesPagination.resetPage,
  });
  const previewMeta = useMemo(
    () => batches.find((batch) => batch.id === previewBatchId) ?? null,
    [batches, previewBatchId],
  );
  const previewSummary = useMemo(() => {
    if (!previewBatch) return null;

    const trackedLines = previewBatch.lines.map((line) => ({
      id: line.id,
      name: line.ingredient.name,
      quantity: Number(line.quantityAP),
      unit: line.unit,
      totalCost: Number(line.totalCost),
    }));
    const trackedTotal = trackedLines.reduce(
      (sum, line) => sum + line.totalCost,
      0,
    );
    const unmatched = previewBatch.unmatchedLines ?? [];

    return {
      trackedTotal,
      trackedLines,
      unmatched,
      unmatchedValue: unmatched.reduce((sum, item) => {
        const total =
          typeof item.rawItem?.Total === "number" ? item.rawItem.Total : 0;
        return sum + total;
      }, 0),
      capturedLineCount: trackedLines.length + unmatched.length,
      matchCoveragePct:
        trackedLines.length + unmatched.length > 0
          ? Math.round(
              (trackedLines.length / (trackedLines.length + unmatched.length)) *
                100,
            )
          : 100,
      topCostLines: [...trackedLines]
        .sort((left, right) => right.totalCost - left.totalCost)
        .slice(0, 5),
    };
  }, [previewBatch]);
  const readinessChecks = useMemo<ReadinessCheck[]>(
    () => [
      {
        label: "Supplier assigned",
        detail: supplierId
          ? "This invoice will be tied to a real supplier record."
          : "Choose the supplier before saving the batch.",
        status: supplierId ? "complete" : "attention",
      },
      {
        label: "Invoice dated",
        detail: invoiceDate
          ? `Invoice date captured as ${invoiceDate}.`
          : "Set the invoice date so reporting periods stay correct.",
        status: invoiceDate ? "complete" : "attention",
      },
      {
        label: "Line capture",
        detail:
          completeManualLines > 0
            ? `${completeManualLines} line${completeManualLines === 1 ? "" : "s"} ready to normalize.`
            : "Add at least one complete invoice line.",
        status: completeManualLines > 0 ? "complete" : "attention",
      },
      {
        label: "Row quality",
        detail:
          incompleteManualLines === 0
            ? "All visible rows are complete."
            : `${incompleteManualLines} line${incompleteManualLines === 1 ? "" : "s"} still need attention.`,
        status:
          incompleteManualLines === 0
            ? "complete"
            : completeManualLines > 0
              ? "attention"
              : "pending",
      },
      {
        label: "Reference hygiene",
        detail: missingReference
          ? "Invoice reference is optional, but adding it makes audits and later lookup easier."
          : "Reference captured for easier lookup later.",
        status: missingReference ? "pending" : "complete",
      },
    ],
    [
      supplierId,
      invoiceDate,
      completeManualLines,
      incompleteManualLines,
      missingReference,
    ],
  );
  const uploadRows = useMemo<ReadinessRow[]>(
    () =>
      uploadResult?.ok
        ? [
            {
              label: "Supplier",
              value: uploadResult.supplier ?? "Detected",
              emphasis: "secondary",
              valueClassName: "text-base leading-6",
            },
            { label: "Created", value: uploadResult.linesCreated ?? 0 },
            {
              label: "Skipped",
              value: uploadResult.linesSkipped ?? 0,
              valueClassName:
                (uploadResult.linesSkipped ?? 0) > 0
                  ? "text-(--tone-warning-foreground)"
                  : undefined,
            },
            {
              label: "Invoice total",
              value: formatAud(uploadResult.totalCost ?? 0),
              emphasis: "primary",
            },
          ]
        : [
            {
              label: "Selected file",
              value: invoiceFile?.name ?? "No file selected",
              emphasis: "secondary",
              valueClassName: invoiceFile
                ? "text-foreground text-base leading-6"
                : "text-muted-foreground text-base leading-6",
            },
            { label: "Created", value: "—" },
            { label: "Skipped", value: "—" },
            { label: "Invoice total", value: "—", emphasis: "primary" },
          ],
    [invoiceFile, uploadResult],
  );
  const uploadChecks = useMemo<ReadinessCheck[]>(
    () => [
      {
        label: "File staged",
        detail: invoiceFile
          ? `${invoiceFile.name} is ready for procurement intake.`
          : "Choose an invoice JSON export to stage the next import.",
        status: invoiceFile ? "complete" : "pending",
      },
      {
        label: "Supplier capture",
        detail: uploadResult?.ok
          ? `${uploadResult.supplier ?? "The supplier"} was matched and the invoice was imported.`
          : uploadResult?.existingBatchId
            ? "A duplicate invoice already exists in history and needs an explicit replace decision."
            : "The importer will detect or create the supplier during intake.",
        status: uploadResult?.ok
          ? "complete"
          : uploadResult?.existingBatchId
            ? "attention"
            : "pending",
      },
      {
        label: "Line normalization",
        detail: uploadResult?.ok
          ? `${uploadResult.linesCreated ?? 0} line${uploadResult.linesCreated === 1 ? "" : "s"} were normalized into live AP costing.`
          : "Created and skipped lines appear here right after a successful import.",
        status: uploadResult?.ok ? "complete" : "pending",
      },
      {
        label: "Duplicate protection",
        detail: uploadResult?.existingBatchId
          ? "Delete and re-import only if this file should supersede the existing invoice batch."
          : uploadResult?.ok
            ? "No duplicate invoice was detected during intake."
            : "Duplicate checks run automatically during upload.",
        status: uploadResult?.existingBatchId
          ? "attention"
          : uploadResult?.ok
            ? "complete"
            : "pending",
      },
    ],
    [invoiceFile, uploadResult],
  );
  const previewSummaryCard = previewMeta ? (
    <AdminSummaryCard
      title="Invoice Summary"
      rows={
        previewSummary
          ? [
              {
                label: "Tracked lines",
                value: previewSummary.trackedLines.length,
              },
              {
                label: "Coverage",
                value: `${previewSummary.matchCoveragePct}%`,
              },
              {
                label: "Unmatched value",
                value:
                  previewSummary.unmatchedValue > 0
                    ? formatAud(previewSummary.unmatchedValue)
                    : "None",
              },
            ]
          : [
              {
                label: "Saved lines",
                value: previewMeta.capturedLineCount,
              },
              { label: "Supplier", value: previewMeta.supplier.name },
              {
                label: "Coverage",
                value: `${previewMeta.matchCoveragePct}%`,
              },
            ]
      }
      footer={
        previewSummary
          ? {
              label: "Tracked total",
              value: formatAud(previewSummary.trackedTotal),
            }
          : {
              label: "Invoice total",
              value: formatAud(previewMeta.invoiceTotal),
            }
      }
      className="max-w-none"
    />
  ) : null;
  const previewTitle =
    previewBatch?.supplier.name ??
    previewMeta?.supplier.name ??
    "Invoice preview";
  const previewDescription = previewBatch
    ? `${previewBatch.invoiceRef ? `${previewBatch.invoiceRef} · ` : ""}Invoice dated ${formatPurchaseDate(previewBatch.invoiceDate)} · imported ${formatPurchaseDate(previewBatch.importedAt)}.`
    : previewMeta
      ? `${previewMeta.invoiceRef ? `${previewMeta.invoiceRef} · ` : ""}Loading quick summary for ${previewMeta._count.lines} saved lines.`
      : "Loading invoice summary.";

  return (
    <div className="flex flex-col gap-8">
      <AdminPageHeader
        eyebrow="Cost Intake"
        title="Purchases"
        description="Record supplier invoices in the same operating layer that drives ingredient costs. The normalization step translates pack-level buying into base-unit reality for the engine."
        metrics={[
          {
            label: "Invoice Batches",
            value: batches.length,
            description: "saved purchase imports",
            emphasis: "secondary",
          },
          {
            label: "30d Invoice Value",
            value: formatAud(recentSpend),
            description: "tracked plus unmatched recent invoice spend",
          },
          {
            label: "Match Gaps",
            value: batchesWithGaps,
            description: "invoice batches still carrying unmatched lines",
            emphasis: "secondary",
          },
          {
            label: "Draft Total",
            value: formatAud(draftTotal),
            description: "invoice amount being entered",
            emphasis: "primary",
          },
        ]}
      />

      {/* Quick action: Scan invoice */}
      <div className="flex items-center gap-3 rounded-xl border border-border/70 bg-secondary/50 px-5 py-3">
        <Camera className="size-5 text-primary" />
        <div className="flex-1">
          <p className="text-sm font-medium">Got a supplier invoice?</p>
          <p className="text-xs text-muted-foreground">Upload a PDF or image and let the configured AI extract it automatically.</p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link href="/admin/purchases/scan">Scan Invoice</Link>
        </Button>
      </div>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.18fr)_minmax(20rem,0.82fr)]">
        <Card
          id="upload"
          className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm"
        >
          <CardHeader className="gap-3 px-6 py-6">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <FileJson className="size-5" />
              </div>
              <div>
                <CardTitle className="text-lg">Upload Invoice JSON</CardTitle>
                <CardDescription className="text-sm">
                  MarketMan / procurement system export
                </CardDescription>
              </div>
            </div>
            <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
              Drop the invoice JSON from your procurement system. Ingredients
              are matched by name, the supplier is found or created
              automatically, and each line is normalized to base units.
            </p>
          </CardHeader>
          <CardContent className="flex flex-col gap-5 px-6 pb-6 pt-0">
            <FileDropzone
              file={invoiceFile}
              onSelect={(file) => {
                if (file) {
                  setInvoiceFile(file);
                  setUploadResult(null);
                  setUploadValidation(null);
                }
              }}
              accept=".json"
              title="Drop invoice JSON"
              hint="Click to browse or drag the procurement export here"
              ariaLabel="Upload invoice JSON file"
              className="px-5 py-7"
            />

            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium text-foreground">
                What happens next
              </p>
              <p className="text-sm leading-6 text-muted-foreground">
                Supplier identity, invoice lines and line totals are translated
                into live AP evidence so ingredient costs update from real
                purchase history instead of manual estimates.
              </p>
            </div>
          </CardContent>
        </Card>

        <div className="flex flex-col gap-4 xl:sticky xl:top-24 xl:self-start">
          <AdminReadinessCard
            title="Import status"
            description="Use this rail to confirm whether the procurement export is staged, safe to import and ready to update live AP costing."
            rows={uploadRows}
            checks={uploadChecks}
            action={
              uploadResult?.existingBatchId ? (
                <Button
                  variant="outline"
                  disabled={replacing}
                  onClick={handleReplace}
                  className="w-full"
                >
                  {replacing ? (
                    <>
                      <Loader2
                        data-icon="inline-start"
                        className="animate-spin"
                      />
                      Replacing invoice
                    </>
                  ) : (
                    "Delete existing & re-import"
                  )}
                </Button>
              ) : (
                <div className="flex w-full flex-col gap-2">
                  <Button
                    variant="outline"
                    onClick={handleInvoiceValidate}
                    disabled={!invoiceFile || uploading || validatingUpload}
                    className="w-full"
                  >
                    {validatingUpload ? (
                      <>
                        <Loader2
                          data-icon="inline-start"
                          className="animate-spin"
                        />
                        Validating invoice
                      </>
                    ) : (
                      "Validate invoice"
                    )}
                  </Button>
                  <Button
                    onClick={handleInvoiceUpload}
                    disabled={!invoiceFile || uploading || validatingUpload}
                    className="w-full"
                  >
                    {uploading ? (
                      <>
                        <Loader2
                          data-icon="inline-start"
                          className="animate-spin"
                        />
                        Importing invoice
                      </>
                    ) : (
                      <>
                        <UploadCloud data-icon="inline-start" />
                        Import invoice
                      </>
                    )}
                  </Button>
                </div>
              )
            }
          />

          {uploadValidation?.ok && !uploadResult?.ok ? (
            <ImportReviewPanel
              accepted={uploadValidation.matchedLines ?? 0}
              rejected={uploadValidation.unmatchedItems?.length ?? 0}
              warnings={
                uploadValidation.duplicateBatch
                  ? [
                      `Duplicate of ${uploadValidation.duplicateBatch.importedAt.slice(0, 10)}.`,
                    ]
                  : []
              }
              assumptions={[
                `${uploadValidation.supplier ?? "Supplier detected"}${uploadValidation.invoiceDate ? ` · ${formatPurchaseDate(uploadValidation.invoiceDate)}` : ""}`,
              ]}
              canContinue
              nextAction="Import the invoice when the skipped lines are acceptable, or fix the source file and validate again."
            />
          ) : null}

          {uploadValidation && !uploadValidation.ok ? (
            <ErrorState
              title="Validation failed"
              description={
                uploadValidation.error ?? "The server rejected the invoice."
              }
              dataSaved="unknown"
              action={{
                label: "Validate again",
                onClick: () => {
                  void handleInvoiceValidate();
                },
              }}
            />
          ) : null}

          {uploadResult && !uploadResult.ok ? (
            <ErrorState
              title="Import failed"
              description={uploadResult.error ?? "The invoice was not imported."}
              dataSaved={uploadResult.existingBatchId ? "unknown" : false}
              action={{
                label: "Try import again",
                onClick: () => {
                  void handleInvoiceUpload();
                },
              }}
            />
          ) : null}

          {uploadResult?.ok && (uploadResult.linesSkipped ?? 0) > 0 ? (
            <Collapsible
              key={
                uploadResult.existingBatchId ??
                uploadResult.invoiceRef ??
                String(uploadResult.linesSkipped)
              }
              defaultOpen={false}
              className="rounded-[1.35rem] border border-(--tone-warning-border) bg-(--tone-warning-bg)"
            >
              <div className="flex items-start justify-between gap-3 px-5 py-4">
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-sm font-semibold text-(--tone-warning-foreground)">
                    {uploadResult.linesSkipped} skipped item
                    {uploadResult.linesSkipped === 1 ? "" : "s"}
                  </p>
                  <p className="text-sm leading-6 text-(--tone-warning-foreground)/80">
                    Review the unmatched invoice names before relying on the
                    imported batch.
                  </p>
                </div>
                <CollapsibleTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-(--tone-warning-foreground)"
                  >
                    Show items
                    <ChevronsUpDown data-icon="inline-end" />
                  </Button>
                </CollapsibleTrigger>
              </div>
              <CollapsibleContent>
                <Separator className="bg-(--tone-warning-border)" />
                <div className="flex flex-wrap gap-2 px-5 py-4">
                  {uploadResult.unmatchedItems?.map((item) => (
                    <Badge
                      key={`${item.name}-${item.reason}`}
                      variant="outline"
                      className="text-xs"
                    >
                      {item.name}
                    </Badge>
                  ))}
                </div>
              </CollapsibleContent>
            </Collapsible>
          ) : (
            <AdminRailNote
              icon={<TrendingUp className="size-4" />}
              title={
                uploadResult?.ok
                  ? "AP evidence refreshed"
                  : "Procurement intake guidance"
              }
              description={
                uploadResult?.ok
                  ? "A clean invoice import gives the costing engine fresher supplier evidence before manual edits or weekly reporting."
                  : "Use procurement JSON when possible. It keeps supplier naming, invoice totals and unmatched lines more consistent than manual entry."
              }
            />
          )}
        </div>
      </div>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.34fr)_minmax(21rem,0.66fr)]">
        <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
          <CardHeader className="gap-3 px-6 py-6">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <Receipt className="size-5" />
              </div>
              <div>
                <CardTitle className="text-lg">Manual invoice intake</CardTitle>
                <CardDescription className="text-sm">
                  Capture supplier evidence and refresh live AP pricing
                </CardDescription>
              </div>
            </div>
            <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
              Record the invoice exactly as received. On save, each line is
              converted into base-unit cost and the latest supplier evidence
              refreshes live AP pricing across the model.
            </p>
          </CardHeader>
          <CardContent className="px-6 pb-6 pt-0">
            <div className="flex flex-col gap-8">
              <div className="shell-card-muted px-5 py-5 sm:px-6 sm:py-6">
                <div className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(16rem,0.8fr)] xl:items-start">
                  <div className="flex flex-col gap-5">
                    <div className="flex flex-col gap-1.5">
                      <p className="eyebrow">Invoice header</p>
                      <p className="text-[1.15rem] font-semibold tracking-[-0.03em] text-foreground">
                        Lock the evidence first
                      </p>
                      <p className="text-sm leading-6 text-muted-foreground">
                        Supplier, invoice date and reference define the audit
                        trail before any line is normalized into live AP.
                      </p>
                    </div>

                    <div className="grid gap-4 lg:grid-cols-3">
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="purchase-supplier">Supplier</Label>
                        <Select
                          value={supplierId || undefined}
                          onValueChange={setSupplierId}
                        >
                          <SelectTrigger id="purchase-supplier">
                            <SelectValue placeholder="Select supplier" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              {suppliers.map((supplier) => (
                                <SelectItem
                                  key={supplier.id}
                                  value={supplier.id}
                                >
                                  {supplier.name}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="purchase-date">Invoice date</Label>
                        <Input
                          id="purchase-date"
                          type="date"
                          value={invoiceDate}
                          onChange={(event) =>
                            setInvoiceDate(event.target.value)
                          }
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="purchase-ref">Invoice reference</Label>
                        <Input
                          id="purchase-ref"
                          placeholder="Optional"
                          value={invoiceRef}
                          onChange={(event) =>
                            setInvoiceRef(event.target.value)
                          }
                        />
                      </div>
                    </div>
                  </div>

                  <AdminSummaryCard
                    title="Invoice snapshot"
                    rows={[
                      {
                        label: "Supplier",
                        value: selectedSupplierName,
                        emphasis: "secondary",
                        valueClassName: !supplierId
                          ? "text-muted-foreground"
                          : undefined,
                      },
                      {
                        label: "Invoice date",
                        value: formattedDraftInvoiceDate,
                        emphasis: "secondary",
                        valueClassName: !invoiceDate
                          ? "text-muted-foreground"
                          : undefined,
                      },
                      {
                        label: "Reference",
                        value: invoiceRef || "Optional",
                        emphasis: "secondary",
                        valueClassName: missingReference
                          ? "text-muted-foreground"
                          : undefined,
                      },
                    ]}
                    footer={{
                      label: "Draft total",
                      value: formatAud(draftTotal),
                      emphasis: "primary",
                    }}
                    className="max-w-none bg-background/18"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div className="flex flex-col gap-1.5">
                    <p className="eyebrow">Invoice lines</p>
                    <p className="text-[1.15rem] font-semibold tracking-[-0.03em] text-foreground">
                      Capture the invoice line by line
                    </p>
                    <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
                      Match the ingredient, confirm the purchased unit and enter
                      the total line value exactly as shown on the supplier
                      invoice. The engine handles the base-unit conversion on
                      save.
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setLines([
                        ...lines,
                        {
                          ingredientId: "",
                          quantityAP: 0,
                          unit: "KG",
                          totalCost: 0,
                        },
                      ])
                    }
                  >
                    <Plus data-icon="inline-start" />
                    Add Line
                  </Button>
                </div>

                <div className="metric-strip lg:grid-cols-3">
                  <div className="metric-tile">
                    <p className="metric-label">Ready lines</p>
                    <p className="metric-value">{completeManualLines}</p>
                    <p className="metric-meta">
                      captured cleanly and ready to normalize
                    </p>
                  </div>
                  <div className="metric-tile metric-tile-secondary">
                    <p className="metric-label">Needs attention</p>
                    <p className="metric-value">{incompleteManualLines}</p>
                    <p className="metric-meta">
                      rows still missing ingredient, quantity or line value
                    </p>
                  </div>
                  <div className="metric-tile metric-tile-primary">
                    <p className="metric-label">Draft total</p>
                    <p className="metric-value">{formatAud(draftTotal)}</p>
                    <p className="metric-meta">
                      running invoice total before normalization
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-4">
                  {lines.map((line, index) => {
                    const diagnostic = manualLineDiagnostics[index] ?? {
                      index,
                      isComplete: false,
                      issues: [
                        "Select ingredient",
                        "Enter quantity",
                        "Enter total cost",
                      ],
                      ingredientName: null,
                      ingredientUnit: null,
                    };

                    return (
                      <ManualPurchaseLineEditor
                        key={`${index}-${line.ingredientId}-${line.unit}`}
                        index={index}
                        line={line}
                        diagnostic={diagnostic}
                        ingredientOptions={ingredientOptions}
                        canRemove={lines.length > 1}
                        onUpdateLine={updateLine}
                        onRemove={(lineIndex) =>
                          setLines((current) =>
                            current.filter(
                              (_, itemIndex) => itemIndex !== lineIndex,
                            ),
                          )
                        }
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="flex flex-col gap-4 xl:sticky xl:top-24 xl:self-start">
          <AdminReadinessCard
            title="Normalization checkpoint"
            description="Use this rail for the final audit before the invoice updates live AP costing."
            rows={[
              {
                label: "Supplier",
                value: selectedSupplierName,
                emphasis: "secondary",
                valueClassName: supplierId
                  ? "text-foreground"
                  : "text-muted-foreground",
              },
              {
                label: "Invoice date",
                value: formattedDraftInvoiceDate,
                emphasis: "secondary",
                valueClassName: invoiceDate
                  ? "text-foreground"
                  : "text-muted-foreground",
              },
              {
                label: "Ready lines",
                value: completeManualLines,
              },
              {
                label: "Draft total",
                value: formatAud(draftTotal),
                emphasis: "primary",
              },
            ]}
            checks={readinessChecks}
            action={
              <Button
                onClick={handleSubmit}
                disabled={saving || !manualEntryReady}
                className="w-full"
              >
                {saving ? (
                  <>
                    <Loader2
                      data-icon="inline-start"
                      className="animate-spin"
                    />
                    Saving invoice
                  </>
                ) : (
                  "Save and normalize batch"
                )}
              </Button>
            }
          />

          {result ? (
            <Alert
              variant={result.ok ? "default" : "destructive"}
              className={
                result.ok
                  ? "rounded-[1.35rem] border-border/55 bg-card/42 shadow-none"
                  : "rounded-[1.35rem] border-destructive/35 bg-destructive/6 shadow-none"
              }
            >
              {result.ok ? (
                <CheckCircle2 className="h-4 w-4 text-(--tone-success-foreground)" />
              ) : (
                <AlertCircle className="h-4 w-4" />
              )}
              <AlertTitle>
                {result.ok ? "Invoice batch saved" : "Invoice batch failed"}
              </AlertTitle>
              <AlertDescription className="text-sm leading-6">
                {result.message}
              </AlertDescription>
            </Alert>
          ) : (
            <AdminRailNote
              icon={<TrendingUp className="size-4" />}
              title="How normalization works"
              description="Each line is converted into base quantity and base-unit cost, then the latest supplier evidence refreshes current ingredient AP pricing."
            />
          )}
        </div>
      </div>

      <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
        <CardHeader className="gap-3 px-6 py-6">
          <CardTitle className="text-lg">Invoice history</CardTitle>
          <CardDescription className="max-w-3xl text-sm leading-6">
            Review recorded invoices, confirm supplier attribution and use the
            quick preview before opening the full detail.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-6 pb-6 pt-0">
          {!loading && batches.length > 0 && (
            <TableToolbar
              title="Saved invoices"
              searchPlaceholder="Filter by supplier or reference..."
              searchValue={search}
              onSearch={(term) => updateViewParams({ q: term })}
              count={filteredBatches.length}
              filters={
                <AdminSavedViews
                  label="Saved views"
                  value={view}
                  onValueChange={(value) => updateViewParams({ view: value })}
                  options={viewOptions}
                />
              }
            />
          )}
          {loading ? (
            <TableSkeleton columns={7} />
          ) : batches.length === 0 ? (
            <div className="py-8">
              <AdminEmptyState
                icon={<Receipt />}
                title="No purchase batches yet"
                description="Imported invoices will appear here with supplier, reference and line count once the first batch is saved."
                reason="No supplier invoices have been saved."
                impact="Food cost variance, price spike and overbuying checks will stay limited until purchase history is available."
                action={{ label: "Import invoice", href: "#upload" }}
                className="border-0 bg-transparent py-2"
              />
            </div>
          ) : filteredBatches.length === 0 ? (
            <div className="py-8">
              <AdminEmptyState
                icon={<Receipt />}
                title="No batches match your filter"
                description="Try another supplier or invoice reference."
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => updateViewParams({ q: "", view: "all" })}
                  >
                    Clear filters
                  </Button>
                }
                className="border-0 bg-transparent py-2"
              />
            </div>
          ) : (
            <div className="table-shell-muted overflow-x-auto">
              <Table className="min-w-[760px]">
                <TableHeader>
                  <TableRow>
                    <SortableTableHead
                      column="invoiceDate"
                      label="Invoice Date"
                      sort={sort}
                      onSort={toggleSort}
                    >
                      Invoice Date
                    </SortableTableHead>
                    <SortableTableHead
                      column="supplier"
                      label="Supplier"
                      sort={sort}
                      onSort={toggleSort}
                    >
                      Supplier
                    </SortableTableHead>
                    <SortableTableHead
                      column="reference"
                      label="Reference"
                      sort={sort}
                      onSort={toggleSort}
                    >
                      Reference
                    </SortableTableHead>
                    <SortableTableHead
                      column="lines"
                      label="Lines"
                      sort={sort}
                      onSort={toggleSort}
                      className="hidden md:table-cell"
                    >
                      Lines
                    </SortableTableHead>
                    <SortableTableHead
                      column="total"
                      label="Total"
                      sort={sort}
                      onSort={toggleSort}
                      align="right"
                    >
                      Total
                    </SortableTableHead>
                    <SortableTableHead
                      column="importedAt"
                      label="Imported At"
                      sort={sort}
                      onSort={toggleSort}
                      className="hidden lg:table-cell"
                    >
                      Imported At
                    </SortableTableHead>
                    <TableHead className="w-24" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {batchesPagination.pageItems.map((batch) => (
                    <TableRow
                      key={batch.id}
                      className="cursor-pointer"
                      tabIndex={0}
                      onClick={() =>
                        router.push(`/admin/purchases/${batch.id}`)
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          router.push(`/admin/purchases/${batch.id}`);
                        }
                      }}
                    >
                      <TableCell className="font-medium tabular-nums">
                        {formatPurchaseDate(batch.invoiceDate)}
                      </TableCell>
                      <TableCell>
                        <AdminTableCellStack
                          title={batch.supplier.name}
                          description={`${batch.supplier.leadTimeDays} day${batch.supplier.leadTimeDays === 1 ? "" : "s"} lead time`}
                          meta={
                            <span>{batch.matchCoveragePct}% of invoice matched</span>
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <AdminTableCellStack
                          title={
                            batch.invoiceRef ? (
                              <Badge variant="outline" className="font-mono">
                                {batch.invoiceRef}
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground">
                                Not provided
                              </span>
                            )
                          }
                          description={
                            batch.unmatchedCount > 0
                              ? `${batch.unmatchedCount} unmatched line${batch.unmatchedCount === 1 ? "" : "s"} · ${formatAud(batch.unmatchedValue)} at risk`
                              : "Fully matched import"
                          }
                          titleClassName={batch.invoiceRef ? "w-fit" : ""}
                        />
                      </TableCell>
                      <TableCell className="hidden tabular-nums md:table-cell">
                        <AdminTableCellStack
                          title={batch.capturedLineCount}
                          description={
                            `${batch._count.lines} tracked · ${batch.matchCoveragePct}% matched`
                          }
                          titleClassName="tabular-nums"
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <AdminTableCellStack
                          title={formatAud(batch.invoiceTotal)}
                          description={
                            batch.unmatchedValue > 0
                              ? `Tracked ${formatAud(batch.totalCost)} · ${formatAud(batch.unmatchedValue)} still unmatched`
                              : "Tracked total equals invoice value"
                          }
                          titleClassName="tabular-nums font-semibold text-right"
                          descriptionClassName="text-right"
                          className="items-end"
                        />
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground lg:table-cell">
                        {formatPurchaseDate(batch.importedAt)}
                      </TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="text-muted-foreground hover:text-foreground"
                            onClick={(event) => {
                              event.stopPropagation();
                              openPreview(batch.id);
                            }}
                            aria-label={`Preview invoice ${batch.invoiceRef ?? batch.supplier.name}`}
                          >
                            <Eye />
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                className="text-muted-foreground hover:text-destructive"
                                disabled={deleting === batch.id}
                                onClick={(event) => event.stopPropagation()}
                                aria-label={`Delete batch ${batch.id.slice(0, 8)}`}
                              >
                                {deleting === batch.id ? (
                                  <Loader2 className="animate-spin" />
                                ) : (
                                  <Trash2 />
                                )}
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>
                                  Delete purchase batch?
                                </AlertDialogTitle>
                                <AlertDialogDescription>
                                  This removes the invoice for{" "}
                                  {batch.supplier.name}
                                  {batch.invoiceRef
                                    ? ` (${batch.invoiceRef})`
                                    : ""}{" "}
                                  and all normalized lines created from it.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction
                                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                  onClick={() => {
                                    void handleDelete(batch.id);
                                  }}
                                  disabled={deleting === batch.id}
                                >
                                  {deleting === batch.id ? (
                                    <Loader2
                                      data-icon="inline-start"
                                      className="animate-spin"
                                    />
                                  ) : null}
                                  Delete batch
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <TablePagination pagination={batchesPagination} />
            </div>
          )}
        </CardContent>
      </Card>

      <AdminHistoryPreviewDialog
        open={previewBatchId !== null}
        onOpenChange={handlePreviewChange}
        title={previewTitle}
        description={previewDescription}
        badge={
          previewMeta?.invoiceRef || previewBatch?.invoiceRef ? (
            <Badge variant="outline" className="font-mono">
              {previewBatch?.invoiceRef ?? previewMeta?.invoiceRef}
            </Badge>
          ) : (
            <Badge variant="outline">No reference</Badge>
          )
        }
        summary={previewSummaryCard}
        loading={previewLoading}
        error={previewError}
        footer={
          previewBatchId ? (
            <>
              <Button
                variant="outline"
                onClick={() => handlePreviewChange(false)}
              >
                Close
              </Button>
              <Button
                onClick={() => {
                  const targetId = previewBatchId;
                  if (!targetId) return;
                  handlePreviewChange(false);
                  router.push(`/admin/purchases/${targetId}`);
                }}
              >
                Open full invoice
                <ArrowUpRight data-icon="inline-end" />
              </Button>
            </>
          ) : null
        }
      >
        {previewSummary?.topCostLines.length ? (
          <div className="flex flex-col gap-4">
            <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none">
              <CardHeader>
                <CardTitle className="text-base">Highest-Cost Lines</CardTitle>
                <CardDescription>
                  Quick read of the invoice lines driving the biggest cost
                  impact.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="table-shell-muted overflow-x-auto">
                  <Table className="min-w-[560px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Ingredient</TableHead>
                        <TableHead className="text-right">Qty</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {previewSummary.topCostLines.map((line) => (
                        <TableRow key={line.id}>
                          <TableCell className="font-medium">
                            {line.name}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {line.quantity} {line.unit}
                          </TableCell>
                          <TableCell className="text-right tabular-nums font-semibold">
                            {formatAud(line.totalCost)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>

            {previewSummary.unmatched.length > 0 ? (
              <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none">
                <CardHeader>
                  <CardTitle className="text-base">Needs Follow-Up</CardTitle>
                  <CardDescription>
                    These invoice names were not matched during import and
                    should be reviewed before relying on the batch.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  {previewSummary.unmatched.slice(0, 6).map((item) => (
                    <Badge
                      key={`${item.name}-${item.reason}`}
                      variant="outline"
                      className="text-xs"
                    >
                      {item.name}
                    </Badge>
                  ))}
                </CardContent>
              </Card>
            ) : null}
          </div>
        ) : (
          <AdminEmptyState
            icon={<Receipt />}
            title="No tracked lines in this invoice"
            description="The batch exists, but there are no normalized purchase lines available for preview."
            reason="The imported lines were not matched into tracked ingredients."
            impact="This invoice cannot support price variance or usage checks until lines are matched."
            className="border-0 bg-transparent py-8"
          />
        )}
      </AdminHistoryPreviewDialog>
    </div>
  );
}

export default function PurchasesPage() {
  return (
    <Suspense fallback={<TableSkeleton columns={7} />}>
      <PurchasesPageContent />
    </Suspense>
  );
}
