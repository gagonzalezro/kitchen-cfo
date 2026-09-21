"use client";

// /admin/settings — Restaurant settings (concept, emails, FC% target, feature flags, AI scan)

import { useCallback, useEffect, useState } from "react";
import { Download, History, Save, Loader2, Sliders, ScanLine, CheckCircle2, AlertTriangle } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { useSession } from "@/lib/auth-client";
import { AdminPageHeader } from "@/components/admin/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FLAG_CATEGORY_LABELS,
  FLAG_CATEGORY_ORDER,
  type FlagCategory,
} from "@/domain/config/feature-flags";

type CalibrationEntry = {
  id: string;
  field: string;
  oldValue: string;
  newValue: string;
  reason: string;
  changedAt: string;
};

type FlagEntry = {
  id: string;
  description: string;
  category: FlagCategory;
  defaultOn: boolean;
  enabled: boolean;
  hasOverride: boolean;
};

type RestaurantData = {
  id: string;
  name: string;
  concept: string | null;
  ownerEmail: string | null;
  chefEmail: string | null;
  chefPhone: string | null;
  foodCostTargetPct: number;
};

type ScanConfigData = {
  scanProvider: string | null;
  ollamaVisionModel: string | null;
  ollamaBaseUrl: string | null;
  resolvedProvider: string | null;
  hasAnthropicKey: boolean;
  envOllamaVisionModel: string | null;
  ollama: { available: boolean; baseUrl: string; error: string | null };
};

export default function SettingsPage() {
  const session = useSession();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [calibrations, setCalibrations] = useState<CalibrationEntry[]>([]);
  const [flags, setFlags] = useState<FlagEntry[]>([]);
  const [flagSaving, setFlagSaving] = useState<string | null>(null);

  // Restaurant form state
  const [name, setName] = useState("");
  const [concept, setConcept] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [chefEmail, setChefEmail] = useState("");
  const [chefPhone, setChefPhone] = useState("");
  const [targetPct, setTargetPct] = useState("");

  // AI scan config state
  const [scanConfig, setScanConfig] = useState<ScanConfigData | null>(null);
  const [scanProvider, setScanProvider] = useState<string>("");
  const [ollamaVisionModel, setOllamaVisionModel] = useState("");
  const [ollamaBaseUrl, setOllamaBaseUrl] = useState("");
  const [scanSaving, setScanSaving] = useState(false);

  const loadCalibrations = useCallback(() => {
    fetch("/api/calibrations")
      .then((r) => r.json())
      .then((data) => { if (Array.isArray(data)) setCalibrations(data); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (session.isPending || !session.data) return;
    let cancelled = false;
    Promise.all([
      fetch("/api/restaurant").then((r) => r.json()),
      fetch("/api/calibrations").then((r) => r.json()).catch(() => []),
      fetch("/api/admin/feature-flags").then((r) => r.json()).catch(() => []),
      fetch("/api/admin/scan-config").then((r) => r.json()).catch(() => null),
    ])
      .then(([d, cals, fl, sc]: [RestaurantData, CalibrationEntry[], FlagEntry[], ScanConfigData | null]) => {
        if (cancelled) return;
        setName(d.name);
        setConcept(d.concept ?? "");
        setOwnerEmail(d.ownerEmail ?? "");
        setChefEmail(d.chefEmail ?? "");
        setChefPhone(d.chefPhone ?? "");
        setTargetPct(String(d.foodCostTargetPct));
        if (Array.isArray(cals)) setCalibrations(cals);
        if (Array.isArray(fl)) setFlags(fl);
        if (sc) {
          setScanConfig(sc);
          setScanProvider(sc.scanProvider ?? "auto");
          setOllamaVisionModel(sc.ollamaVisionModel ?? "");
          setOllamaBaseUrl(sc.ollamaBaseUrl ?? "");
        }
      })
      .catch(() => { if (!cancelled) toast.error("Failed to load settings"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [session.isPending, session.data]);

  async function handleSave() {
    setSaving(true);
    try {
      const res = await fetch("/api/restaurant", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          concept: concept.trim() || null,
          ownerEmail: ownerEmail.trim() || null,
          chefEmail: chefEmail.trim() || null,
          chefPhone: chefPhone.trim() || null,
          foodCostTargetPct: parseFloat(targetPct) || undefined,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        toast.error(err.error ?? "Save failed");
        return;
      }

      await res.json();
      toast.success("Settings saved");
      // Server-side records calibration history automatically — refresh log
      loadCalibrations();
    } catch {
      toast.error("Network error");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveScan() {
    setScanSaving(true);
    try {
      const res = await fetch("/api/admin/scan-config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scanProvider: scanProvider === "auto" ? null : scanProvider,
          ollamaVisionModel: ollamaVisionModel.trim() || null,
          ollamaBaseUrl: ollamaBaseUrl.trim() || null,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        toast.error(err.error ?? "Save failed");
        return;
      }
      const updated: ScanConfigData = await res.json();
      setScanConfig((prev) => prev ? { ...prev, ...updated } : updated);
      toast.success("Scan provider saved");
    } catch {
      toast.error("Network error");
    } finally {
      setScanSaving(false);
    }
  }

  async function toggleFlag(flagId: string, enabled: boolean) {
    setFlagSaving(flagId);
    try {
      const res = await fetch("/api/admin/feature-flags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ flagId, enabled }),
      });
      if (res.ok) {
        setFlags((prev) =>
          prev.map((f) => (f.id === flagId ? { ...f, enabled, hasOverride: true } : f))
        );
        toast.success("Flag updated");
      } else {
        toast.error("Failed to update flag");
      }
    } catch {
      toast.error("Network error");
    } finally {
      setFlagSaving(null);
    }
  }

  async function resetFlag(flagId: string) {
    setFlagSaving(flagId);
    try {
      const res = await fetch("/api/admin/feature-flags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ flagId, enabled: null }),
      });
      if (res.ok) {
        const def = flags.find((f) => f.id === flagId);
        setFlags((prev) =>
          prev.map((f) =>
            f.id === flagId
              ? { ...f, enabled: def?.defaultOn ?? true, hasOverride: false }
              : f
          )
        );
        toast.success("Flag reset to default");
      } else {
        toast.error("Failed to reset flag");
      }
    } catch {
      toast.error("Network error");
    } finally {
      setFlagSaving(null);
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col gap-6">
        <AdminPageHeader
          eyebrow="Configuration"
          title="Settings"
          description="Restaurant profile, food cost target and email delivery configuration."
          action={
            <Button variant="outline" asChild>
              <Link href="/api/admin/export?type=calibrations">
                <Download data-icon="inline-start" />
                Export CSV
              </Link>
            </Button>
          }
        />
        <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
          <CardContent className="flex flex-col gap-4 px-6 py-6">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeader
        eyebrow="Configuration"
        title="Settings"
        description="Restaurant profile, food cost target and email delivery configuration."
        action={
          <Button variant="outline" asChild>
            <Link href="/api/admin/export?type=calibrations">
              <Download data-icon="inline-start" />
              Export CSV
            </Link>
          </Button>
        }
      />

      <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
        <CardContent className="flex flex-col gap-5 px-6 py-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="name">Restaurant name</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Fonda Mexican"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="target">Food cost target %</Label>
              <Input
                id="target"
                type="number"
                min={1}
                max={99}
                step={0.5}
                value={targetPct}
                onChange={(e) => setTargetPct(e.target.value)}
                placeholder="e.g. 29"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="concept">Concept / cuisine</Label>
            <Textarea
              id="concept"
              value={concept}
              onChange={(e) => setConcept(e.target.value)}
              placeholder="e.g. Modern Mexican street food"
              rows={2}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ownerEmail">Owner email (for reports)</Label>
              <Input
                id="ownerEmail"
                type="email"
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                placeholder="owner@restaurant.com"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="chefEmail">Chef email (for briefings)</Label>
              <Input
                id="chefEmail"
                type="email"
                value={chefEmail}
                onChange={(e) => setChefEmail(e.target.value)}
                placeholder="chef@restaurant.com"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="chefPhone">Chef phone (WhatsApp push, E.164)</Label>
            <Input
              id="chefPhone"
              type="tel"
              value={chefPhone}
              onChange={(e) => setChefPhone(e.target.value)}
              placeholder="+61400000000"
              maxLength={16}
            />
            <p className="text-xs text-muted-foreground">
              Format: +[country][number] — e.g. +61400000000. Used for weekly Chef Control Loop push.
            </p>
          </div>

          <div className="flex justify-end">
            <Button onClick={handleSave} disabled={saving}>
              {saving ? (
                <Loader2 className="mr-1 size-4 animate-spin" />
              ) : (
                <Save className="mr-1 size-4" />
              )}
              Save changes
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* AI Scan Provider */}
      {scanConfig && (
        <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
          <CardContent className="flex flex-col gap-5 px-6 py-6">
            <div className="flex items-center gap-2">
              <ScanLine className="size-4 text-muted-foreground" />
              <h2 className="text-sm font-semibold">AI Scan Provider</h2>
              {scanConfig.resolvedProvider ? (
                <Badge variant="secondary" className="text-xs gap-1">
                  <CheckCircle2 className="size-3" />
                  {scanConfig.resolvedProvider === "ollama" ? "Local AI" : "Anthropic"}
                </Badge>
              ) : (
                <Badge variant="destructive" className="text-xs gap-1">
                  <AlertTriangle className="size-3" />
                  Not configured
                </Badge>
              )}
            </div>

            <p className="text-xs text-muted-foreground">
              Select which AI provider scans supplier invoices at{" "}
              <Link href="/admin/purchases/scan" className="underline underline-offset-2">
                Purchases → Scan Invoice
              </Link>
              .
            </p>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="scanProvider">Provider</Label>
                <Select value={scanProvider} onValueChange={setScanProvider}>
                  <SelectTrigger id="scanProvider">
                    <SelectValue placeholder="Auto-detect" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Auto-detect</SelectItem>
                    <SelectItem value="ollama">Ollama (local)</SelectItem>
                    <SelectItem value="anthropic">Anthropic (Claude)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ollamaVisionModel">
                  Ollama vision model
                </Label>
                <Input
                  id="ollamaVisionModel"
                  value={ollamaVisionModel}
                  onChange={(e) => setOllamaVisionModel(e.target.value)}
                  placeholder={scanConfig.envOllamaVisionModel ?? "e.g. llava:latest"}
                  disabled={scanProvider === "anthropic"}
                />
              </div>
            </div>

            {(scanProvider === "ollama" || scanProvider === "auto") && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ollamaBaseUrl">Ollama base URL</Label>
                <Input
                  id="ollamaBaseUrl"
                  value={ollamaBaseUrl}
                  onChange={(e) => setOllamaBaseUrl(e.target.value)}
                  placeholder="http://127.0.0.1:11434 (default)"
                />
              </div>
            )}

            {/* Ollama status */}
            {scanProvider !== "anthropic" && (
              <div className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                scanConfig.ollama.available
                  ? "border-(--tone-success-border) bg-(--tone-success-bg)/20 text-(--tone-success-foreground)"
                  : "border-(--tone-danger-border) bg-(--tone-danger-bg)/20 text-(--tone-danger-foreground)"
              }`}>
                {scanConfig.ollama.available ? (
                  <CheckCircle2 className="size-3.5 shrink-0" />
                ) : (
                  <AlertTriangle className="size-3.5 shrink-0" />
                )}
                {scanConfig.ollama.available
                  ? `Ollama running at ${scanConfig.ollama.baseUrl}`
                  : (scanConfig.ollama.error ?? "Ollama not reachable")}
              </div>
            )}

            {scanProvider === "anthropic" && !scanConfig.hasAnthropicKey && (
              <div className="flex items-center gap-2 rounded-lg border border-(--tone-danger-border) bg-(--tone-danger-bg)/20 px-3 py-2 text-xs text-(--tone-danger-foreground)">
                <AlertTriangle className="size-3.5 shrink-0" />
                ANTHROPIC_API_KEY is not set. Add it to your environment variables.
              </div>
            )}

            <div className="flex justify-end">
              <Button onClick={handleSaveScan} disabled={scanSaving}>
                {scanSaving ? (
                  <Loader2 className="mr-1 size-4 animate-spin" />
                ) : (
                  <Save className="mr-1 size-4" />
                )}
                Save scan settings
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Feature Flags */}
      {flags.length > 0 && (
        <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
          <CardContent className="flex flex-col gap-4 px-6 py-5">
            <div className="flex items-center gap-2">
              <Sliders className="size-4 text-muted-foreground" />
              <h2 className="text-sm font-semibold">Feature Flags</h2>
              <Badge variant="secondary" className="text-xs">{flags.length}</Badge>
            </div>

            {FLAG_CATEGORY_ORDER.map((cat) => {
              const group = flags.filter((f) => f.category === cat);
              if (group.length === 0) return null;
              return (
                <div key={cat} className="flex flex-col gap-2">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    {FLAG_CATEGORY_LABELS[cat]}
                  </p>
                  {group.map((flag) => (
                    <div
                      key={flag.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border/40 bg-background/50 px-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium">{flag.description}</p>
                        <p className="font-mono text-[10px] text-muted-foreground/70">{flag.id}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {flag.hasOverride && (
                          <button
                            className="text-[10px] text-muted-foreground/60 hover:text-muted-foreground underline"
                            onClick={() => resetFlag(flag.id)}
                            disabled={flagSaving === flag.id}
                          >
                            reset
                          </button>
                        )}
                        <Switch
                          checked={flag.enabled}
                          onCheckedChange={(checked) => toggleFlag(flag.id, checked)}
                          disabled={flagSaving === flag.id}
                          aria-label={`Toggle ${flag.id}`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Calibration History */}
      <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
        <CardContent className="flex flex-col gap-4 px-6 py-5">
          <div className="flex items-center gap-2">
            <History className="size-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold">Calibration History</h2>
            {calibrations.length > 0 && (
              <Badge variant="secondary" className="text-xs">{calibrations.length}</Badge>
            )}
          </div>

          {calibrations.length === 0 ? (
            <p className="text-xs text-muted-foreground">No calibration changes recorded yet.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {calibrations.slice(0, 20).map((c) => (
                <div key={c.id} className="flex items-start justify-between gap-3 rounded-lg border border-border/40 bg-background/50 px-3 py-2">
                  <div className="min-w-0">
                    <span className="text-xs font-semibold">{c.field}</span>
                    <span className="ml-2 text-xs text-muted-foreground">
                      {c.oldValue} → {c.newValue}
                    </span>
                    <p className="text-xs text-muted-foreground">{c.reason}</p>
                  </div>
                  <span className="shrink-0 text-[10px] text-muted-foreground/60">
                    {new Date(c.changedAt).toLocaleDateString("en-AU")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
