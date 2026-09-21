"use client";

// src/components/admin/inbound-email-banner.tsx
// Displays the restaurant's dedicated inbound email address for zero-portal invoice intake.

import { useEffect, useState } from "react";
import { Check, Copy, Mail, ScanLine, Sparkles } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export function InboundEmailBanner() {
  const [inboundEmail, setInboundEmail] = useState<string>("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    async function loadAddress() {
      try {
        const res = await fetch("/api/restaurant");
        if (res.ok) {
          const data = await res.json();
          if (data.inboundEmail) {
            setInboundEmail(data.inboundEmail);
          } else if (data.id) {
            setInboundEmail(`invoices+${data.id}@inbound.profitlens.app`);
          }
        }
      } catch {
        setInboundEmail("invoices@inbound.profitlens.app");
      }
    }
    loadAddress();
  }, []);

  const handleCopy = () => {
    if (!inboundEmail) return;
    navigator.clipboard.writeText(inboundEmail);
    setCopied(true);
    toast.success("Inbound email copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 sm:p-5">
      <div className="flex items-start gap-3.5">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 mt-0.5">
          <Mail className="size-4.5" />
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-foreground">
              Zero-Portal Invoice Intake
            </span>
            <Badge variant="outline" className="text-[11px] font-medium border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
              <Sparkles className="mr-1 size-3" /> Auto-Draft
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground max-w-xl">
            Auto-forward supplier invoice PDFs (Bidfood, PFD, Countrywide) to your venue address. Invoices are parsed and matched into purchase batches automatically.
          </p>
          <div className="flex items-center gap-2 pt-0.5">
            <code className="select-all rounded bg-background px-2.5 py-1 font-mono text-xs font-semibold text-foreground border border-border/80 break-all">
              {inboundEmail || "Loading address..."}
            </code>
            <Button
              variant="outline"
              size="sm"
              onClick={handleCopy}
              disabled={!inboundEmail}
              className="h-7 px-2 gap-1 text-xs"
            >
              {copied ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </Button>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 self-start md:self-center shrink-0">
        <Button variant="outline" size="sm" asChild className="gap-1.5">
          <Link href="/admin/purchases/scan">
            <ScanLine className="size-3.5" />
            Upload PDF / Scan
          </Link>
        </Button>
      </div>
    </div>
  );
}
