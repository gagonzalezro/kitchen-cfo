"use client";

// /admin/settings — Restaurant settings (concept, emails, FC% target, feature flags)

import { useCallback, useEffect, useState } from "react";
import { Download, History, Save, Loader2, Sliders } from "lucide-react";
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
  category: string;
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
  foodCostTargetPct: number;
};

export default function SettingsPage() {
  const session = useSession();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [calibrations, setCalibrations] = useState<CalibrationEntry[]>([]);
  const [flags, setFlags] = useState<FlagEntry[]>([]);
  const [flagSaving, setFlagSaving] = useState<string | null>(null);

  // Form state
  const [name, setName] = useState("");
  const [concept, setConcept] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [chefEmail, setChefEmail] = useState("");
  const [targetPct, setTargetPct] = useState("");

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
    ])
      .then(([d, cals, fl]: [RestaurantData, CalibrationEntry[], FlagEntry[]]) => {
        if (cancelled) return;
        setName(d.name);
        setConcept(d.concept ?? "");
        setOwnerEmail(d.ownerEmail ?? "");
        setChefEmail(d.chefEmail ?? "");
        setTargetPct(String(d.foodCostTargetPct));
        if (Array.isArray(cals)) setCalibrations(cals);
        if (Array.isArray(fl)) setFlags(fl);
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

      {/* Feature Flags */}
      {flags.length > 0 && (
        <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
          <CardContent className="flex flex-col gap-4 px-6 py-5">
            <div className="flex items-center gap-2">
              <Sliders className="size-4 text-muted-foreground" />
              <h2 className="text-sm font-semibold">Feature Flags</h2>
              <Badge variant="secondary" className="text-xs">{flags.length}</Badge>
            </div>

            {(["detector", "narrative", "engine"] as const).map((cat) => {
              const group = flags.filter((f) => f.category === cat);
              if (group.length === 0) return null;
              return (
                <div key={cat} className="flex flex-col gap-2">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{cat}</p>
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
