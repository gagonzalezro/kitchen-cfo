"use client";

// /admin/modules — Customer module management.
// Owner sees what each contracted module resolves, its contract state,
// active/paused, dependencies, pending data, effect of pausing and the
// allowed action. PATCH flips only the operational preference; commercial
// grants live in a separate admin-only flow.

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";

type ModuleEntry = {
  id: string;
  label: string;
  solves: string;
  contracted: boolean;
  contractOrigin: string | null;
  contractValidUntil: string | null;
  trialEndsAt: string | null;
  suspended: boolean;
  active: boolean;
  paused: boolean;
  dependencies: string[];
  pendingData: string[];
  effectOfPausing: string;
  blockedWhilePaused: string[];
  allowedAction: string;
  capabilities: {
    canReadHistory: boolean;
    canWrite: boolean;
    canRunAutomation: boolean;
    canExport: boolean;
  };
  reasons: string[];
};

export default function ModulesPage() {
  const [loading, setLoading] = useState(true);
  const [modules, setModules] = useState<ModuleEntry[]>([]);
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/modules");
      if (!res.ok) throw new Error("Failed to load modules");
      setModules(await res.json());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load modules");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function toggle(moduleId: string, enabled: boolean) {
    setSaving(moduleId);
    try {
      const res = await fetch(`/api/admin/modules/${moduleId}/settings`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Failed to update module");
      }
      toast.success(enabled ? "Module activated" : "Module paused");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update module");
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Modules"
        description="Manage what you contracted: active or paused, and what pausing does."
      />
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : (
        modules.map((mod) => (
          <Card key={mod.id}>
            <CardContent className="space-y-3 pt-6">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold">{mod.label}</h2>
                  <p className="text-sm text-muted-foreground">{mod.solves}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={mod.contracted && !mod.suspended ? "default" : "secondary"}>
                    {mod.suspended
                      ? "Suspended"
                      : mod.contracted
                        ? `Contracted${mod.contractOrigin ? ` · ${mod.contractOrigin}` : ""}`
                        : "Not contracted"}
                  </Badge>
                  <Badge variant={mod.active ? "default" : "outline"}>
                    {mod.active ? "Active" : "Paused"}
                  </Badge>
                </div>
              </div>
              {mod.dependencies.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  Depends on: {mod.dependencies.join(", ")}
                </p>
              )}
              {mod.pendingData.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  Pending data: {mod.pendingData.join(" ")}
                </p>
              )}
              <p className="text-sm">
                Pausing effect: {mod.effectOfPausing}{" "}
                {mod.blockedWhilePaused.length > 0 && (
                  <span className="text-muted-foreground">
                    Blocked while paused: {mod.blockedWhilePaused.join(", ")}.
                  </span>
                )}
              </p>
              <p className="text-sm text-muted-foreground">Allowed now: {mod.allowedAction}</p>
              {mod.reasons.length > 0 && (
                <p className="text-xs text-muted-foreground">{mod.reasons.join(" ")}</p>
              )}
              <div className="flex items-center gap-3 pt-2">
                <Switch
                  checked={!mod.paused}
                  disabled={saving === mod.id || !mod.contracted || mod.suspended}
                  onCheckedChange={(checked) => toggle(mod.id, checked)}
                  aria-label={`${mod.label} active`}
                />
                <span className="text-sm">
                  {!mod.contracted
                    ? "Contact admin to contract this module."
                    : mod.suspended
                      ? "Suspended — renew to restore."
                      : mod.paused
                        ? "Paused — flip to resume automations."
                        : "Active"}
                </span>
                {saving === mod.id && <Loader2 className="h-4 w-4 animate-spin" />}
                <Button variant="ghost" size="sm" onClick={load}>
                  Refresh
                </Button>
              </div>
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}
