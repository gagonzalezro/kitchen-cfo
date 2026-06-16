"use client";

// src/app/admin/intake/components/invoice-upload-card.tsx
// Stub card for invoice photo upload — deferred to Phase 2.

import { Camera, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function InvoiceUploadCard() {
  return (
    <Card className="border-border bg-card shadow-[var(--shadow-soft)] opacity-75">
      <CardHeader className="px-6 py-5">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-[var(--soft-amber)] text-[#c56f00]">
            <Camera className="size-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <CardTitle className="text-base font-bold text-[var(--text-primary)]">
                Upload Invoice Photo
              </CardTitle>
              <Badge variant="outline" className="text-xs text-muted-foreground">
                <Clock className="mr-1 size-3" />
                Coming in Phase 2
              </Badge>
            </div>
            <CardDescription className="mt-0.5 text-sm">
              Take a photo or upload a PDF of a supplier invoice
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="px-6 pb-6">
        <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-muted/30 px-6 py-10 text-center">
          <Camera className="mb-3 size-10 text-muted-foreground/50" />
          <p className="text-sm font-medium text-muted-foreground">
            Invoice photo upload is coming in Phase 2
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            For now, use the Import CSV option or the Purchases section to add invoice data
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
