"use client";

// Public booking page: pick a date → choose a time (or propose one) → confirm.
// No auth. Rate-limited server-side. Suspended modules render as unavailable.

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

type Rules = {
  maxPartySize: number;
  minPartySize: number;
  minAdvanceHours: number;
  maxAdvanceDays: number;
};

type Slot = { id: string; startMinutes: number; capacity: number; remaining: number };

function fmtMinutes(m: number): string {
  return `${Math.floor(m / 60).toString().padStart(2, "0")}:${(m % 60).toString().padStart(2, "0")}`;
}

function todayYmd(): string {
  return new Date().toISOString().slice(0, 10);
}

export function PublicBookingPage({ slug }: { slug: string }) {
  const [name, setName] = useState<string | null>(null);
  const [rules, setRules] = useState<Rules | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [date, setDate] = useState(todayYmd());
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotId, setSlotId] = useState<string | null>(null);
  const [guest, setGuest] = useState({ name: "", phone: "", partySize: "2", time: "" });
  const [done, setDone] = useState<{ status: string; manageToken: string; needsReview: boolean } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch(`/api/bookings/public/${slug}/info`).then(async (r) => {
      if (!r.ok) {
        setUnavailable(true);
        return;
      }
      const data = await r.json();
      setName(data.restaurantName as string);
      setRules(data.rules as Rules);
    });
  }, [slug]);

  const loadSlots = useCallback(async () => {
    setSlotsLoading(true);
    setSlotId(null);
    try {
      const r = await fetch(`/api/bookings/public/${slug}/availability?date=${date}`);
      if (!r.ok) throw new Error((await r.json()).error ?? "Failed to load times");
      setSlots(((await r.json()).slots as Slot[]).filter((s) => s.remaining > 0));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load times");
      setSlots([]);
    } finally {
      setSlotsLoading(false);
    }
  }, [slug, date]);

  useEffect(() => {
    if (name) loadSlots();
  }, [name, loadSlots]);

  async function submit() {
    if (!guest.name.trim() || !guest.phone.trim()) {
      toast.error("Name and phone are required");
      return;
    }
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        name: guest.name.trim(),
        phone: guest.phone.trim(),
        partySize: Number(guest.partySize),
      };
      if (slotId) body.slotId = slotId;
      else {
        if (!guest.time) throw new Error("Pick a time");
        body.scheduledAt = new Date(`${date}T${guest.time}:00`).toISOString();
      }
      const r = await fetch(`/api/bookings/public/${slug}/reservations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw new Error((await r.json()).error ?? "Failed to book");
      setDone(await r.json());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to book");
    } finally {
      setSaving(false);
    }
  }

  if (unavailable) {
    return (
      <Card className="mx-auto mt-16 max-w-md">
        <CardHeader><CardTitle>Online booking unavailable</CardTitle></CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Please call the restaurant directly to book a table.
        </CardContent>
      </Card>
    );
  }

  if (!name || !rules) {
    return <div className="mx-auto mt-16 max-w-md"><Skeleton className="h-64 w-full" /></div>;
  }

  if (done) {
    return (
      <Card className="mx-auto mt-16 max-w-md">
        <CardHeader><CardTitle>{done.needsReview ? "Request received" : "Booked!"}</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <p>
            {done.needsReview
              ? "Your party is large — the restaurant will confirm shortly."
              : "Your table is confirmed. See you soon!"}
          </p>
          <p className="text-muted-foreground">
            Keep this link to manage or cancel (up to {rules.minAdvanceHours}h+ in advance policies apply):
          </p>
          <a className="break-all underline" href={`/book/${slug}/manage/${done.manageToken}`}>
            Manage my booking
          </a>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="mx-auto mt-8 max-w-md">
      <CardHeader>
        <CardTitle>Book a table — {name}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label>Date</Label>
          <Input type="date" value={date} min={todayYmd()} onChange={(e) => setDate(e.target.value)} />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label>Time</Label>
          {slotsLoading ? (
            <Skeleton className="h-10 w-full" />
          ) : slots.length > 0 ? (
            <div className="grid grid-cols-3 gap-2">
              {slots.map((s) => (
                <Button
                  key={s.id}
                  variant={slotId === s.id ? "default" : "outline"}
                  onClick={() => setSlotId(s.id)}
                >
                  {fmtMinutes(s.startMinutes)}
                </Button>
              ))}
            </div>
          ) : (
            <>
              <Input type="time" value={guest.time} onChange={(e) => setGuest((g) => ({ ...g, time: e.target.value }))} />
              <p className="text-xs text-muted-foreground">No fixed slots that day — propose a time.</p>
            </>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <Label>Name</Label>
            <Input value={guest.name} onChange={(e) => setGuest((g) => ({ ...g, name: e.target.value }))} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>Phone</Label>
            <Input value={guest.phone} onChange={(e) => setGuest((g) => ({ ...g, phone: e.target.value }))} />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label>Party size ({rules.minPartySize}–{rules.maxPartySize})</Label>
          <Input
            type="number"
            min={rules.minPartySize}
            max={rules.maxPartySize}
            value={guest.partySize}
            onChange={(e) => setGuest((g) => ({ ...g, partySize: e.target.value }))}
          />
        </div>

        <Button onClick={submit} disabled={saving}>
          {saving ? "Booking…" : "Confirm booking"}
        </Button>
      </CardContent>
    </Card>
  );
}
