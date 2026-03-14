"use client";

import { useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  Database,
  Leaf,
  Loader2,
  Package,
  BarChart2,
  ShoppingBag,
  Truck,
  UtensilsCrossed,
  UploadCloud,
} from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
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
    return null;
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Import Data
        </h1>
        <p className="text-sm text-muted-foreground">
          Bulk-import reference data from your POS system. Re-importing updates
          prices and names without creating duplicates.
        </p>
      </div>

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

function PasteImportCard() {
  const [text, setText] = useState("");
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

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
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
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
          }}
          rows={6}
          className="font-mono text-xs"
        />

        <Button
          onClick={handleImport}
          disabled={!text.trim() || uploading}
          className="w-full"
          size="sm"
        >
          {uploading ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Detecting &amp; importing…
            </>
          ) : (
            <>
              <Database className="size-4" />
              Auto-detect &amp; Import
            </>
          )}
        </Button>

        {result &&
          (result.ok ? (
            <Alert>
              <CheckCircle2 className="size-4 text-green-500" />
              <AlertTitle>
                {TYPE_LABELS[result.type ?? ""] ?? "Import"} complete
              </AlertTitle>
              <AlertDescription className="text-xs">
                {result.total} total · {result.created} created ·{" "}
                {result.updated} updated
                {(result.skipped ?? 0) > 0 && ` · ${result.skipped} skipped`}
                {(result.filteredNoPosCode ?? 0) > 0 &&
                  ` · ${result.filteredNoPosCode} without POS code`}
                {(result.subtype === "sub-recipe" || result.subtype === "menu-item") && (
                  <>
                    {" "}
                    · {result.ingredientsLinked ?? 0} ingredients linked
                    {(result.ingredientsAutoCreated ?? 0) > 0 &&
                      ` · ${result.ingredientsAutoCreated} ingredients auto-created`}
                    {(result.posItemsLinked ?? 0) > 0 &&
                      ` · ${result.posItemsLinked} POS code${result.posItemsLinked === 1 ? "" : "s"} linked`}
                  </>
                )}
                {(result.suppliersCreated ?? 0) > 0 &&
                  ` · ${result.suppliersCreated} supplier${result.suppliersCreated === 1 ? "" : "s"} created`}
                {(result.suppliersUpdated ?? 0) > 0 &&
                  ` · ${result.suppliersUpdated} supplier${result.suppliersUpdated === 1 ? "" : "s"} already exist`}
              </AlertDescription>
            </Alert>
          ) : (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertTitle>Import failed</AlertTitle>
              <AlertDescription className="text-xs">
                {result.error}
              </AlertDescription>
            </Alert>
          ))}
      </CardContent>
    </Card>
  );
}

function ImportCard({ config }: { config: ImportConfig }) {
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const Icon = config.icon;

  function handleFileSelect(selected: File | null | undefined) {
    if (selected) {
      setFile(selected);
      setResult(null);
    }
  }

  function handleDrop(event: React.DragEvent) {
    event.preventDefault();
    setIsDragging(false);
    handleFileSelect(event.dataTransfer.files[0]);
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
    <Card className="flex flex-col">
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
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
        {/* Dropzone */}
        <div
          role="button"
          tabIndex={0}
          aria-label={`Upload ${config.title} file`}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 transition-colors",
            isDragging
              ? "border-primary/60 bg-primary/5"
              : file
                ? "border-border bg-secondary/50"
                : "border-border/70 bg-secondary/30 hover:border-border hover:bg-secondary/50"
          )}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ")
              fileInputRef.current?.click();
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          <UploadCloud
            className={cn(
              "size-5",
              isDragging ? "text-primary" : "text-muted-foreground"
            )}
          />
          {file ? (
            <p className="text-sm font-medium text-foreground">{file.name}</p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Drop <span className="font-mono">{config.fileName}</span> or
              click to browse
            </p>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept={config.accept ?? ".json"}
            className="hidden"
            onChange={(e) => handleFileSelect(e.target.files?.[0])}
          />
        </div>

        <Button
          onClick={handleUpload}
          disabled={!file || uploading}
          className="w-full"
          size="sm"
        >
          {uploading ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Importing…
            </>
          ) : (
            <>
              <Database className="size-4" />
              Import
            </>
          )}
        </Button>

        {/* Result */}
        {result &&
          (result.ok ? (
            <Alert>
              <CheckCircle2 className="size-4 text-green-500" />
              <AlertTitle>Import complete</AlertTitle>
              <AlertDescription className="text-xs">
                {result.format && (
                  <span className="uppercase">{result.format} · </span>
                )}
                {result.total} total · {result.created} created ·{" "}
                {result.updated} updated
                {(result.skipped ?? 0) > 0 && ` · ${result.skipped} skipped`}
                {(result.filteredNoPosCode ?? 0) > 0 &&
                  ` · ${result.filteredNoPosCode} without POS code`}
              </AlertDescription>
            </Alert>
          ) : (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertTitle>Import failed</AlertTitle>
              <AlertDescription className="text-xs">
                {result.error}
              </AlertDescription>
            </Alert>
          ))}
      </CardContent>
    </Card>
  );
}
