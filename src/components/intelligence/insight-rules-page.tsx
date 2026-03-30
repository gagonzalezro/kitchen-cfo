"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Download,
  Loader2,
  Plus,
  Settings2,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/lib/auth-client";
import { AdminPageHeader } from "@/components/admin/page-header";
import { TableToolbar } from "@/components/admin/table-toolbar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import type { InsightRuleEvaluation } from "@/services/intelligence/types";

type RuleMetric =
  | "RECURRING_INGREDIENT_LEAKAGE"
  | "RECURRENT_WASTE"
  | "PURCHASE_SURGE"
  | "SUPPLIER_PRICE_VOLATILITY"
  | "BRANCH_VARIANCE";

type RuleSeverity = "INFO" | "WATCH" | "CRITICAL";
type RuleScope = "RESTAURANT" | "BRAND";

const RULE_METRICS: Array<{ value: RuleMetric; label: string }> = [
  { value: "RECURRING_INGREDIENT_LEAKAGE", label: "Recurring ingredient leakage" },
  { value: "RECURRENT_WASTE", label: "Recurrent waste" },
  { value: "PURCHASE_SURGE", label: "Purchase surge" },
  { value: "SUPPLIER_PRICE_VOLATILITY", label: "Supplier price volatility" },
  { value: "BRANCH_VARIANCE", label: "Branch variance" },
];

function exportCsv() {
  window.location.href = "/api/admin/export?type=insight-rules";
}

function severityVariant(value: InsightRuleEvaluation["severity"]) {
  switch (value) {
    case "CRITICAL":
      return "destructive" as const;
    case "WATCH":
      return "secondary" as const;
    default:
      return "outline" as const;
  }
}

function RuleDialog({
  open,
  initialRule,
  saving,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  initialRule: InsightRuleEvaluation | null;
  saving: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (payload: {
    id?: string;
    name: string;
    metric: RuleMetric;
    scope: RuleScope;
    severity: RuleSeverity;
    threshold: number;
    minOccurrences: number;
    note: string;
  }) => Promise<void>;
}) {
  const [name, setName] = useState(() => initialRule?.name ?? "");
  const [metric, setMetric] = useState<RuleMetric>(
    () => initialRule?.metric ?? "RECURRING_INGREDIENT_LEAKAGE",
  );
  const [scope, setScope] = useState<RuleScope>(() => initialRule?.scope ?? "RESTAURANT");
  const [severity, setSeverity] = useState<RuleSeverity>(
    () => initialRule?.severity ?? "WATCH",
  );
  const [threshold, setThreshold] = useState(() => String(initialRule?.threshold ?? 250));
  const [minOccurrences, setMinOccurrences] = useState(
    () => String(initialRule?.minOccurrences ?? 2),
  );
  const [note, setNote] = useState(() => initialRule?.note ?? "");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{initialRule ? "Edit Rule" : "New Rule"}</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="rule-name">Name</Label>
            <Input
              id="rule-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="E.g. Escalate repeated avocado leakage"
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="rule-metric">Metric</Label>
              <Select value={metric} onValueChange={(value) => setMetric(value as RuleMetric)}>
                <SelectTrigger id="rule-metric">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RULE_METRICS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="rule-scope">Scope</Label>
              <Select value={scope} onValueChange={(value) => setScope(value as RuleScope)}>
                <SelectTrigger id="rule-scope">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="RESTAURANT">Restaurant</SelectItem>
                  <SelectItem value="BRAND">Brand</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="rule-severity">Severity</Label>
              <Select value={severity} onValueChange={(value) => setSeverity(value as RuleSeverity)}>
                <SelectTrigger id="rule-severity">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="INFO">Info</SelectItem>
                  <SelectItem value="WATCH">Watch</SelectItem>
                  <SelectItem value="CRITICAL">Critical</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="rule-threshold">Threshold</Label>
              <Input
                id="rule-threshold"
                type="number"
                min={0}
                step={10}
                value={threshold}
                onChange={(event) => setThreshold(event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="rule-occurrences">Min occurrences</Label>
              <Input
                id="rule-occurrences"
                type="number"
                min={1}
                step={1}
                value={minOccurrences}
                onChange={(event) => setMinOccurrences(event.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="rule-note">Note</Label>
            <Textarea
              id="rule-note"
              rows={3}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Optional guidance for the team"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button
            disabled={saving || !name.trim()}
            onClick={() =>
              void onSubmit({
                id: initialRule?.id,
                name,
                metric,
                scope,
                severity,
                threshold: Number(threshold),
                minOccurrences: Number(minOccurrences),
                note,
              })
            }
          >
            {saving ? <Loader2 data-icon="inline-start" className="animate-spin" /> : null}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function InsightRulesPage() {
  const session = useSession();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [rules, setRules] = useState<InsightRuleEvaluation[]>([]);
  const [dialogRule, setDialogRule] = useState<InsightRuleEvaluation | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const loadRules = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/insight-rules", { cache: "no-store" });
      if (!response.ok) {
        throw new Error("Failed to load rules");
      }
      setRules(await response.json());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load rules");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (session.isPending || !session.data) return;
    void loadRules();
  }, [loadRules, session.isPending, session.data]);

  async function saveRule(payload: {
    id?: string;
    name: string;
    metric: RuleMetric;
    scope: RuleScope;
    severity: RuleSeverity;
    threshold: number;
    minOccurrences: number;
    note: string;
  }) {
    setSaving(true);
    try {
      const response = await fetch("/api/admin/insight-rules", {
        method: payload.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        throw new Error("Failed to save rule");
      }
      toast.success(payload.id ? "Rule updated" : "Rule created");
      setDialogOpen(false);
      setDialogRule(null);
      await loadRules();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save rule");
    } finally {
      setSaving(false);
    }
  }

  async function toggleRule(rule: InsightRuleEvaluation, isActive: boolean) {
    try {
      const response = await fetch("/api/admin/insight-rules", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: rule.id, isActive }),
      });
      if (!response.ok) {
        throw new Error("Failed to update rule");
      }
      await loadRules();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update rule");
    }
  }

  async function removeRule(id: string) {
    if (!window.confirm("Delete this rule?")) return;

    try {
      const response = await fetch("/api/admin/insight-rules", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!response.ok) {
        throw new Error("Failed to delete rule");
      }
      toast.success("Rule deleted");
      await loadRules();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to delete rule");
    }
  }

  const filteredRules = rules.filter((rule) =>
    rule.name.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="flex flex-col gap-8">
      <AdminPageHeader
        eyebrow="Rule Engine"
        title="Rules"
        description="Define lightweight thresholds over the intelligence layer so ProfitLens escalates what matters without becoming a workflow engine."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={exportCsv}>
              <Download data-icon="inline-start" />
              Export CSV
            </Button>
            <Button
              onClick={() => {
                setDialogRule(null);
                setDialogOpen(true);
              }}
            >
              <Plus data-icon="inline-start" />
              New Rule
            </Button>
          </div>
        }
        metrics={[
          {
            label: "Rules",
            value: rules.length,
            description: "configured intelligence rules",
          },
          {
            label: "Active",
            value: rules.filter((rule) => rule.isActive).length,
            description: "currently evaluating",
          },
          {
            label: "Triggered",
            value: rules.filter((rule) => rule.matchCount > 0).length,
            description: "rules with current matches",
          },
          {
            label: "Critical",
            value: rules.filter((rule) => rule.severity === "CRITICAL").length,
            description: "high-severity thresholds",
          },
        ]}
      />

      <Card className="gap-0 rounded-xl border-border/45 bg-card/40 py-0 shadow-none backdrop-blur-sm">
        <CardContent className="px-0 py-0">
          <TableToolbar
            title="Configured rules"
            count={filteredRules.length}
            searchPlaceholder="Search rules..."
            searchValue={search}
            onSearch={setSearch}
            actions={
              <Button variant="outline" size="sm" onClick={() => void loadRules()}>
                {loading ? <Loader2 data-icon="inline-start" className="animate-spin" /> : null}
                Refresh
              </Button>
            }
          />

          {loading ? (
            <div className="flex items-center justify-center px-6 py-12">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : filteredRules.length === 0 ? (
            <Empty className="px-6 pb-8">
              <EmptyHeader>
                <EmptyTitle>No rules yet</EmptyTitle>
                <EmptyDescription>
                  Start with a few thresholds for recurring leakage, supplier volatility or branch variance.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="overflow-x-auto px-6 pb-6">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Rule</TableHead>
                    <TableHead>Severity</TableHead>
                    <TableHead className="text-right">Threshold</TableHead>
                    <TableHead className="text-right">Matches</TableHead>
                    <TableHead>Examples</TableHead>
                    <TableHead className="text-right">Active</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRules.map((rule) => (
                    <TableRow key={rule.id}>
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          <span className="font-medium">{rule.name}</span>
                          <span className="text-xs text-muted-foreground">{rule.metric}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={severityVariant(rule.severity)}>{rule.severity}</Badge>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{rule.threshold}</TableCell>
                      <TableCell className="text-right tabular-nums">{rule.matchCount}</TableCell>
                      <TableCell className="max-w-72">
                        <div className="flex flex-col gap-1">
                          {rule.topMatches.length > 0 ? (
                            rule.topMatches.map((match) => (
                              <span key={`${rule.id}-${match.label}`} className="text-xs text-muted-foreground">
                                {match.label} · {match.detail}
                              </span>
                            ))
                          ) : (
                            <span className="text-xs text-muted-foreground">No current matches</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end">
                          <Switch
                            checked={rule.isActive}
                            onCheckedChange={(checked) => void toggleRule(rule, checked)}
                          />
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setDialogRule(rule);
                              setDialogOpen(true);
                            }}
                          >
                            <Settings2 data-icon="inline-start" />
                            Edit
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => void removeRule(rule.id)}>
                            <Trash2 data-icon="inline-start" />
                            Delete
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <RuleDialog
        key={dialogRule?.id ?? "new"}
        open={dialogOpen}
        initialRule={dialogRule}
        saving={saving}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) {
            setDialogRule(null);
          }
        }}
        onSubmit={saveRule}
      />
    </div>
  );
}
