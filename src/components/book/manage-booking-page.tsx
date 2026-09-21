"use client";

// Guest self-service: view a booking and cancel within the cutoff (no auth).

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

type Detail = {
  status: string;
  partySize: number;
  scheduledAt: string;
  guestName: string;
};

export function ManageBookingPage({ slug, token }: { slug: string; token: string }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [missing, setMissing] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    fetch(`/api/bookings/public/${slug}/reservations/${token}`).then(async (r) => {
      if (!r.ok) {
        setMissing(true);
        return;
      }
      setDetail((await r.json()) as Detail);
    });
  }, [slug, token]);

  async function cancel() {
    setCancelling(true);
    try {
      const r = await fetch(`/api/bookings/public/${slug}/reservations/${token}/cancel`, { method: "POST" });
      if (!r.ok) throw new Error((await r.json()).error ?? "Cannot cancel");
      setDetail((d) => (d ? { ...d, status: "CANCELLED" } : d));
      toast.success("Booking cancelled");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Cannot cancel");
    } finally {
      setCancelling(false);
    }
  }

  if (missing) {
    return (
      <Card className="mx-auto mt-16 max-w-md">
        <CardHeader><CardTitle>Booking not found</CardTitle></CardHeader>
        <CardContent className="text-sm text-muted-foreground">Check the link and try again.</CardContent>
      </Card>
    );
  }

  if (!detail) {
    return <div className="mx-auto mt-16 max-w-md"><Skeleton className="h-48 w-full" /></div>;
  }

  const cancellable = detail.status === "PENDING" || detail.status === "CONFIRMED";

  return (
    <Card className="mx-auto mt-16 max-w-md">
      <CardHeader><CardTitle>My booking</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <p>{detail.guestName} · party of {detail.partySize}</p>
        <p>{new Date(detail.scheduledAt).toLocaleString("en-AU", { weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
        <p><Badge variant="secondary">{detail.status}</Badge></p>
        {cancellable ? (
          <Button variant="destructive" onClick={cancel} disabled={cancelling}>
            {cancelling ? "Cancelling…" : "Cancel booking"}
          </Button>
        ) : (
          <p className="text-muted-foreground">This booking can no longer be changed online — call the restaurant.</p>
        )}
      </CardContent>
    </Card>
  );
}
