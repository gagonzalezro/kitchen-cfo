"use client";

// src/app/admin/intake/components/invoice-upload-card.tsx
// Zero-Portal Intake: Email invoices directly or scan manually.

import { useEffect, useState } from "react";
import { Check, Copy, Mail, ScanLine, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function InvoiceUploadCard({ restaurantId }: { restaurantId?: string }) {
  const [inboundEmail, setInboundEmail] = useState<string>(
    restaurantId ? `invoices+${restaurantId}@inbound.profitlens.app` : "",
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (restaurantId) return;

    let mounted = true;

    async function fetchRestaurant() {
      try {
        const res = await fetch("/api/restaurant");
        if (res.ok && mounted) {
          const data = await res.json();
          if (data.inboundEmail) {
            setInboundEmail(data.inboundEmail);
          } else if (data.id) {
            setInboundEmail(`invoices+${data.id}@inbound.profitlens.app`);
          }
        }
      } catch {
        if (mounted) {
          setInboundEmail("invoices@inbound.profitlens.app");
        }
      }
    }
    fetchRestaurant();
    return () => {
      mounted = false;
    };
  }, [restaurantId]);

  const handleCopy = () => {
    if (!inboundEmail) return;
    navigator.clipboard.writeText(inboundEmail);
    setCopied(true);
    toast.success("Inbound address copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Card className="border-border bg-card shadow-[var(--shadow-soft)]">
      <CardHeader className="px-6 py-5">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <Mail className="size-5" />
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-bold text-[var(--text-primary)]">
                Email Invoices
              </CardTitle>
              <Badge variant="secondary" className="text-xs font-semibold">
                Zero-Portal Intake
              </Badge>
            </div>
            <CardDescription className="mt-0.5 text-sm">
              Forward supplier PDFs or set up auto-forwarding from Bidfood, PFD, etc.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="px-6 pb-6 flex flex-col gap-4">
        <div className="flex flex-col gap-2 rounded-xl border border-border/80 bg-muted/40 p-4">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Your venue&apos;s forwarding address
          </span>
          <div className="flex items-center gap-2">
            <code className="flex-1 select-all rounded bg-background px-2.5 py-1.5 font-mono text-xs font-medium text-foreground border border-border/60 break-all">
              {inboundEmail || "Loading address..."}
            </code>
            <Button
              variant="outline"
              size="sm"
              onClick={handleCopy}
              disabled={!inboundEmail}
              className="shrink-0 gap-1.5 h-8 px-2.5"
            >
              {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
              <span className="text-xs">{copied ? "Copied" : "Copy"}</span>
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Invoices emailed here are automatically drafted and matched to your ingredients.
          </p>
        </div>

        <div className="flex items-center justify-between pt-1">
          <span className="text-xs text-muted-foreground">Prefer manual upload?</span>
          <Button variant="ghost" size="sm" asChild className="gap-1 text-xs">
            <Link href="/admin/purchases/scan">
              <ScanLine className="size-3.5" />
              Scan or upload PDF directly
              <ArrowUpRight className="size-3" />
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
