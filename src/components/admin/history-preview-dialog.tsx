"use client";

import type { ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type AdminHistoryPreviewDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  badge?: ReactNode;
  summary?: ReactNode;
  loading?: boolean;
  error?: string | null;
  footer?: ReactNode;
  className?: string;
  children?: ReactNode;
};

export function AdminHistoryPreviewDialog({
  open,
  onOpenChange,
  title,
  description,
  badge,
  summary,
  loading = false,
  error,
  footer,
  className,
  children,
}: AdminHistoryPreviewDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn("gap-0 overflow-hidden p-0 sm:max-w-4xl", className)}>
        <div className="border-b px-6 py-5">
          <DialogHeader className="gap-3 text-left">
            {badge ? <div>{badge}</div> : null}
            <div className="space-y-1">
              <DialogTitle className="text-lg sm:text-xl">{title}</DialogTitle>
              <DialogDescription>{description}</DialogDescription>
            </div>
          </DialogHeader>
        </div>

        <div className="grid gap-6 px-6 py-6 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,18rem)]">
          <div className="flex min-w-0 flex-col gap-4">
            {loading ? (
              <>
                <Skeleton className="h-28 rounded-xl" />
                <Skeleton className="h-56 rounded-xl" />
              </>
            ) : error ? (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Preview unavailable</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : (
              children
            )}
          </div>

          {summary ? (
            <div className="w-full lg:justify-self-end">
              {loading ? (
                <Skeleton className="h-40 w-full rounded-xl" />
              ) : (
                summary
              )}
            </div>
          ) : null}
        </div>

        {footer ? (
          <DialogFooter className="border-t px-6 py-4">{footer}</DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
