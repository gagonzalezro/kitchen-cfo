"use client";

import { useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Leaf,
  Loader2,
  Package,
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
import { toast } from "sonner";

type ImportType = "inventory" | "menuitems" | "subrecipes" | "suppliers" | "mmitem";

interface ImportResult {
  ok: boolean;
  type?: ImportType;
  total?: number;
  created?: number;
  updated?: number;
  skipped?: number;
  filteredNoPosCode?: number;
  error?: string;
}

const IMPORT_CONFIGS = [
  {
    type: "inventory" as ImportType,
    title: "Inventory Items",
    description:
      "Ingredients and purchasable items from your POS inventory export.",
    fileName: "inv.json",
    icon: Package,
    target: "Ingredient",
  },
  {
    type: "menuitems" as ImportType,
    title: "Menu Items",
    description:
      "POS menu items with codes and selling prices. Links sales to recipes.",
    fileName: "menitems-mod.json",
    icon: ShoppingBag,
    target: "PosItem",
  },
  {
    type: "subrecipes" as ImportType,
    title: "Sub-Recipes / Preparations",
    description:
      "Kitchen preparations and sub-recipes. Ingredient links can be added after import.",
    fileName: "subrec.json",
    icon: UtensilsCrossed,
    target: "Recipe",
  },
  {
    type: "suppliers" as ImportType,
    title: "Suppliers",
    description:
      "Import supplier list from POS orders export. Skips duplicates by name.",
    fileName: "orders.json",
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
] as const;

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

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        {IMPORT_CONFIGS.map((config) => (
          <ImportCard key={config.type} config={config} />
        ))}
      </div>
    </div>
  );
}

function ImportCard({
  config,
}: {
  config: (typeof IMPORT_CONFIGS)[number];
}) {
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
            accept=".json"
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
