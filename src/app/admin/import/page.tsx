"use client";

import { useState } from "react";
import {
  ClipboardPaste,
  Database,
  Leaf,
  Loader2,
  Package,
  BarChart2,
  ShoppingBag,
  Truck,
  UtensilsCrossed,
} from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { ErrorState } from "@/components/admin/error-state";
import { ImportReviewPanel } from "@/components/admin/import-review-panel";
import { AdminPageHeader } from "@/components/admin/page-header";
import { FileDropzone } from "@/components/admin/file-dropzone";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

type ImportType = "inventory" | "menuitems" | "subrecipes" | "suppliers" | "mmitem" | "menuprofit";

interface ImportConfig {
  type: ImportType;
  title: string;
  description: string;
  fileName: string;
  accept?: string;
  icon: typeof Package;
  target: string;
}

interface ImportResult {
  ok: boolean;
  type?: ImportType;
  detectedType?: ImportType;
  subtype?: string;
  format?: string;
  total?: number;
  created?: number;
  updated?: number;
  skipped?: number;
  filteredNoPosCode?: number;
  ingredientsLinked?: number;
  ingredientsNotFound?: number;
  ingredientsAutoCreated?: number;
  posItemsLinked?: number;
  suppliersCreated?: number;
  suppliersUpdated?: number;
  archivedCount?: number;
  error?: string;
}

const MULTI_FORMAT_ACCEPT = ".json,.csv,.xlsx,.xls";
const MULTI_FORMAT_HINT = "JSON, CSV or XLSX";

const IMPORT_CONFIGS = [
  {
    type: "inventory" as ImportType,
    title: "Inventory Items",
    description:
      "Ingredients and purchasable items from your POS inventory export.",
    fileName: MULTI_FORMAT_HINT,
    accept: MULTI_FORMAT_ACCEPT,
    icon: Package,
    target: "Ingredient",
  },
  {
    type: "menuitems" as ImportType,
    title: "Menu Items",
    description:
      "POS menu items with codes and selling prices. Links sales to recipes.",
    fileName: MULTI_FORMAT_HINT,
    accept: MULTI_FORMAT_ACCEPT,
    icon: ShoppingBag,
    target: "PosItem",
  },
  {
    type: "subrecipes" as ImportType,
    title: "Sub-Recipes / Preparations",
    description:
      "Kitchen preparations and sub-recipes. Ingredient links can be added after import.",
    fileName: MULTI_FORMAT_HINT,
    accept: MULTI_FORMAT_ACCEPT,
    icon: UtensilsCrossed,
    target: "Recipe",
  },
  {
    type: "suppliers" as ImportType,
    title: "Suppliers",
    description:
      "Import supplier list from POS orders export. Skips duplicates by name.",
    fileName: MULTI_FORMAT_HINT,
    accept: MULTI_FORMAT_ACCEPT,
    icon: Truck,
    target: "Supplier",
  },
  {
    type: "mmitem" as ImportType,
    title: "MarketMan Item",
    description:
      "Single ingredient export from MarketMan item detail. Imports name, base unit, price, yield and pack size conversions.",
    fileName: "item-detail.json",
    icon: Leaf,
    target: "Ingredient",
  },
  {
    type: "menuprofit" as ImportType,
    title: "Menu Profit Report",
    description:
      "MarketMan menu profit JSON. Expands pipe-separated POS codes — creates one PosItem per code across all dishes.",
    fileName: "menu-profit.json",
    icon: BarChart2,
    target: "PosItem",
  },
] satisfies ImportConfig[];

export default function ImportPage() {
  const session = useSession();

  if (session.isPending) {
    return (
      <div className="flex flex-col gap-8">
        <div className="h-20 animate-pulse rounded-xl bg-muted/50" />
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-64 animate-pulse rounded-xl bg-muted/50" />
          ))}
        </div>
      </div>
    );
  }

  return (
      <div className="flex flex-col gap-8">
      <AdminPageHeader
        eyebrow="Bulk Sync"
        title="Import Data"
        description="Bulk-import reference data from your POS system. Re-importing updates prices and names without creating duplicates."
      />

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {IMPORT_CONFIGS.map((config) => (
          <ImportCard key={config.type} config={config} />
        ))}
      </div>

      <PasteImportCard />
    </div>
  );
}

const TYPE_LABELS: Record<string, string> = {
  inventory: "Inventory Items → Ingredient",
  menuitems: "Menu Items → PosItem",
  subrecipes: "Sub-Recipes → Recipe",
  suppliers: "Suppliers → Supplier",
  mmitem: "MarketMan Item → Ingredient",
  menuprofit: "Menu Profit Report → PosItem",
};

function buildImportReview(result: ImportResult) {
  const totalRejected =
    (result.skipped ?? 0) +
    (result.filteredNoPosCode ?? 0) +
    (result.ingredientsNotFound ?? 0);
  const accepted =
    (result.created ?? 0) +
    (result.updated ?? 0) +
    (result.ingredientsLinked ?? 0) +
    (result.ingredientsAutoCreated ?? 0) +
    (result.posItemsLinked ?? 0) +
    (result.suppliersCreated ?? 0) +
    (result.suppliersUpdated ?? 0);

  const warnings = [
    (result.skipped ?? 0) > 0 ? `${result.skipped} row(s) skipped` : null,
    (result.filteredNoPosCode ?? 0) > 0
      ? `${result.filteredNoPosCode} row(s) missing POS code`
      : null,
    (result.ingredientsNotFound ?? 0) > 0
      ? `${result.ingredientsNotFound} ingredient link(s) not found`
      : null,
  ].filter((item): item is string => Boolean(item));

  const assumptions = [
    result.format ? `Detected format: ${result.format.toUpperCase()}` : null,
    result.detectedType
      ? `Detected import type: ${TYPE_LABELS[result.detectedType] ?? result.detectedType}`
      : null,
    result.total != null ? `Source rows reviewed: ${result.total}` : null,
  ].filter((item): item is string => Boolean(item));

  return {
    accepted,
    rejected: totalRejected,
    warnings,
    assumptions,
  };
}

function ImportOutcome({
  result,
  mode,
}: {
  result: ImportResult;
  mode: "preview" | "import";
}) {
  if (!result.ok) {
    return (
      <ErrorState
        title={mode === "preview" ? "Validation failed" : "Import failed"}
        description={result.error ?? "The server rejected this file."}
        dataSaved={mode === "preview" ? "unknown" : false}
      />
    );
  }

  const review = buildImportReview(result);

  return (
    <ImportReviewPanel
      accepted={review.accepted}
      rejected={review.rejected}
      warnings={review.warnings}
      assumptions={review.assumptions}
      canContinue={mode === "preview" || review.accepted > 0}
      nextAction={
        mode === "preview"
          ? "If the counts match the export, run the import. Fix warnings first if they affect report coverage."
          : review.rejected > 0
            ? "Review rejected rows before relying on this data for a Weekly Decision Brief."
            : "This data is ready for review in its matching admin section."
      }
    />
  );
}

function PasteImportCard() {
  const [text, setText] = useState("");
  const [previewing, setPreviewing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  async function handleValidate() {
    const trimmed = text.trim();
    if (!trimmed) return;

    setPreviewing(true);
    setPreview(null);

    const formData = new FormData();
    formData.append("text", trimmed);

    try {
      const res = await fetch("/api/import/validate", {
        method: "POST",
        body: formData,
      });

      const data = await res.json().catch(() => ({
        error: `Server error (${res.status})`,
      }));

      if (res.ok) {
        setPreview({ ok: true, ...data });
      } else {
        setPreview({ ok: false, ...data });
      }
    } catch {
      setPreview({ ok: false, error: "Network error" });
    }

    setPreviewing(false);
  }

  async function handleImport() {
    const trimmed = text.trim();
    if (!trimmed) return;

    setUploading(true);
    setResult(null);

    const formData = new FormData();
    formData.append("text", trimmed);

    try {
      const res = await fetch("/api/import", {
        method: "POST",
        body: formData,
      });

      const data = await res.json().catch(() => ({
        error: `Server error (${res.status})`,
      }));

      if (res.ok || res.status === 201) {
        setResult({ ok: true, ...data });
        setPreview(null);
        toast.success(
          `${TYPE_LABELS[data.type] ?? data.type}: ${data.created ?? 0} new, ${data.updated ?? 0} updated`
        );
      } else {
        setResult({ ok: false, ...data });
        toast.error(data.error ?? "Import failed");
      }
    } catch {
      setResult({ ok: false, error: "Network error" });
      toast.error("Network error");
    }

    setUploading(false);
  }

  return (
    <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ClipboardPaste className="size-5" />
          </div>
          <div>
            <CardTitle className="text-base">Paste JSON</CardTitle>
            <CardDescription className="text-xs">
              Auto-detect type
            </CardDescription>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          Paste raw JSON text from your POS export. The system auto-detects
          whether it contains menu items, inventory, sub-recipes, suppliers, or
          a MarketMan item detail.
        </p>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <Textarea
          placeholder='Paste JSON here — e.g. {"MenuItems": [...]} or {"ItemData": {"Lines": [...]}}'
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setResult(null);
            setPreview(null);
          }}
          rows={6}
          className="font-mono text-xs"
        />

        <Button
          variant="outline"
          onClick={handleValidate}
          disabled={!text.trim() || uploading || previewing}
          className="w-full"
          size="sm"
        >
          {previewing ? (
            <>
              <Loader2 data-icon="inline-start" className="animate-spin" />
              Validating…
            </>
          ) : (
            "Validate JSON"
          )}
        </Button>
        <Button
          onClick={handleImport}
          disabled={!text.trim() || uploading || previewing}
          className="w-full"
          size="sm"
        >
          {uploading ? (
            <>
              <Loader2 data-icon="inline-start" className="animate-spin" />
              Detecting &amp; importing…
            </>
          ) : (
            <>
              <Database data-icon="inline-start" />
              Auto-detect &amp; Import
            </>
          )}
        </Button>

        {preview ? <ImportOutcome result={preview} mode="preview" /> : null}
        {result ? <ImportOutcome result={result} mode="import" /> : null}
      </CardContent>
    </Card>
  );
}

function ImportCard({ config }: { config: ImportConfig }) {
  const [file, setFile] = useState<File | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  const Icon = config.icon;

  function handleFileSelect(selected: File | null | undefined) {
    if (selected) {
      setFile(selected);
      setResult(null);
      setPreview(null);
    }
  }

  async function handleValidate() {
    if (!file) return;

    setPreviewing(true);
    setPreview(null);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("type", config.type);

    try {
      const res = await fetch("/api/import/validate", {
        method: "POST",
        body: formData,
      });

      const data = await res.json().catch(() => ({
        error: `Server error (${res.status})`,
      }));

      if (res.ok) {
        setPreview({ ok: true, ...data });
      } else {
        setPreview({ ok: false, ...data });
      }
    } catch {
      setPreview({ ok: false, error: "Network error" });
    }

    setPreviewing(false);
  }

  async function handleUpload() {
    if (!file) return;

    setUploading(true);
    setResult(null);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("type", config.type);

    try {
      const res = await fetch("/api/import", {
        method: "POST",
        body: formData,
      });

      const data = await res.json().catch(() => ({
        error: `Server error (${res.status})`,
      }));

      if (res.ok || res.status === 201) {
        setResult({ ok: true, ...data });
        setPreview(null);
        toast.success(
          `Imported ${data.created ?? 0} new, updated ${data.updated ?? 0}`
        );
      } else {
        setResult({ ok: false, ...data });
        toast.error(data.error ?? "Import failed");
      }
    } catch {
      setResult({ ok: false, error: "Network error" });
      toast.error("Network error");
    }

    setUploading(false);
  }

  return (
    <Card className="flex flex-col gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon className="size-5" />
          </div>
          <div>
            <CardTitle className="text-base">{config.title}</CardTitle>
            <CardDescription className="text-xs">
              → {config.target}
            </CardDescription>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">{config.description}</p>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col gap-4">
        <FileDropzone
          file={file}
          onSelect={handleFileSelect}
          accept={config.accept ?? ".json"}
          title={`Drop ${config.fileName}`}
          hint="Click to browse or drag the export file here"
          ariaLabel={`Upload ${config.title} file`}
          className="px-4 py-6"
        />

        <Button
          variant="outline"
          onClick={handleValidate}
          disabled={!file || uploading || previewing}
          className="w-full"
          size="sm"
        >
          {previewing ? (
            <>
              <Loader2 data-icon="inline-start" className="animate-spin" />
              Validating…
            </>
          ) : (
            "Validate"
          )}
        </Button>

        <Button
          onClick={handleUpload}
          disabled={!file || uploading || previewing}
          className="w-full"
          size="sm"
        >
          {uploading ? (
            <>
              <Loader2 data-icon="inline-start" className="animate-spin" />
              Importing…
            </>
          ) : (
            <>
              <Database data-icon="inline-start" />
              Import
            </>
          )}
        </Button>

        {preview ? <ImportOutcome result={preview} mode="preview" /> : null}
        {result ? <ImportOutcome result={result} mode="import" /> : null}
      </CardContent>
    </Card>
  );
}
