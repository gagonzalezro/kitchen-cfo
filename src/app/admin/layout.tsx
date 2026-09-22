"use client";

import { ResponsiveShell } from "@/components/brand/responsive-shell";
import { Toaster } from "@/components/ui/sonner";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ResponsiveShell>
      {children}
      <Toaster />
    </ResponsiveShell>
  );
}