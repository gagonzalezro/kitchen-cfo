"use client";

// Bookings admin: reservations ledger + guests + capacity slots + rules.
// Reads stay visible while SUSPENDED; writes are disabled (server enforces 403).

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarCheck, Plus } from "lucide-react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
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
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type ModuleStatus = {
  status: "ACTIVE" | "GRACE" | "SUSPENDED";
  canWrite: boolean;
  paywall: boolean;
};

type Reservation = {
  id: string;
  partySize: number;
  status: "PENDING" | "CONFIRMED" | "CANCELLED" | "NO_SHOW" | "COMPLETED";
  scheduledAt: string;
  notes: string | null;
  guest: { id: string; name: string; email: string | null; phone: string | null };
  slot: { id: string; date: string; startMinutes: number; capacity: number } | null;
};

type Guest = { id: string; name: string; email: string | null; phone: string | null };
type Slot = { id: string; date: string; startMinutes: number; capacity: number; isActive: boolean };

const NEXT: Record<Reservation["status"], Reservation["status"][]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["COMPLETED", "CANCELLED", "NO_SHOW"],
  CANCELLED: [],
  NO_SHOW: [],
  COMPLETED: [],
};

function fmtMinutes(m: number): string {
  const h = Math.floor(m / 60).toString().padStart(2, "0");
  const mm = (m % 60).toString().padStart(2, "0");
  return `${h}:${mm}`;
}

function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("en-AU", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function BookingsPage() {
  const [mod, setMod] = useState<ModuleStatus | null>(null);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loading, setLoading] = useState(true);
  const [resOpen, setResOpen] = useState(false);
  const [guestOpen, setGuestOpen] = useState(false);
  const [slotOpen, setSlotOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [resForm, setResForm] = useState({ guestId: "", partySize: "2", scheduledAt: "", slotId: "", notes: "" });
  const [guestForm, setGuestForm] = useState({ name: "", email: "", phone: "" });
  const [slotForm, setSlotForm] = useState({ date: "", time: "19:00", capacity: "20" });
  const [pubEnabled, setPubEnabled] = useState(false);
  const [pubSlug, setPubSlug] = useState("");
  const [pubSaving, setPubSaving] = useState(false);

  const writable = mod?.canWrite ?? false;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, rRes, gRes, slRes, setRes] = await Promise.all([
        fetch("/api/bookings/status"),
        fetch("/api/bookings/reservations"),
        fetch("/api/bookings/guests"),
        fetch("/api/bookings/slots"),
        fetch("/api/bookings/settings"),
      ]);
      if (!sRes.ok) throw new Error("Failed to load module status");
      if (!rRes.ok) throw new Error("Failed to load reservations");
      setMod((await sRes.json()) as ModuleStatus);
      setReservations((await rRes.json()) as Reservation[]);
      if (gRes.ok) setGuests((await gRes.json()) as Guest[]);
      if (slRes.ok) setSlots((await slRes.json()) as Slot[]);
      if (setRes.ok) {
        const s = (await setRes.json()) as { publicEnabled: boolean; publicSlug: string | null };
        setPubEnabled(s.publicEnabled);
        setPubSlug(s.publicSlug ?? "");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const upcoming = useMemo(
    () => [...reservations].sort((a, b) => +new Date(a.scheduledAt) - +new Date(b.scheduledAt)),
    [reservations]
  );

  async function createReservation() {
    if (!resForm.guestId || !resForm.scheduledAt) {
      toast.error("Guest and date/time are required");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/bookings/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guestId: resForm.guestId,
          partySize: Number(resForm.partySize),
          scheduledAt: new Date(resForm.scheduledAt).toISOString(),
          slotId: resForm.slotId || null,
          notes: resForm.notes || null,
          createdBy: "STAFF",
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to create");
      const created = (await res.json()) as Reservation;
      toast.success(`Reservation ${created.status === "PENDING" ? "pending review" : "confirmed"}`);
      setResOpen(false);
      setResForm({ guestId: "", partySize: "2", scheduledAt: "", slotId: "", notes: "" });
      load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to create");
    } finally {
      setSaving(false);
    }
  }

  async function transition(id: string, toStatus: Reservation["status"]) {
    try {
      const res = await fetch(`/api/bookings/reservations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toStatus, actor: "STAFF" }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to update");
      toast.success(`Moved to ${toStatus}`);
      load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update");
    }
  }

  async function createGuest() {
    if (!guestForm.name.trim()) {
      toast.error("Name is required");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/bookings/guests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(guestForm),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to create guest");
      toast.success("Guest created");
      setGuestOpen(false);
      setGuestForm({ name: "", email: "", phone: "" });
      load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to create guest");
    } finally {
      setSaving(false);
    }
  }

  async function savePublicLink() {
    setPubSaving(true);
    try {
      const res = await fetch("/api/bookings/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          publicEnabled: pubEnabled,
          ...(pubSlug.trim() ? { publicSlug: pubSlug.trim().toLowerCase() } : {}),
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to save");
      const s = (await res.json()) as { publicEnabled: boolean; publicSlug: string | null };
      setPubEnabled(s.publicEnabled);
      setPubSlug(s.publicSlug ?? "");
      toast.success(s.publicEnabled ? "Public booking link is live" : "Public booking link off");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save");
    } finally {
      setPubSaving(false);
    }
  }

  async function createSlot() {    if (!slotForm.date || !slotForm.time) {
      toast.error("Date and time are required");
      return;
    }
    const [h, m] = slotForm.time.split(":").map(Number);
    setSaving(true);
    try {
      const res = await fetch("/api/bookings/slots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: slotForm.date,
          startMinutes: h * 60 + m,
          capacity: Number(slotForm.capacity),
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to create slot");
      toast.success("Slot created");
      setSlotOpen(false);
      setSlotForm({ date: "", time: "19:00", capacity: "20" });
      load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to create slot");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <AdminPageHeader
        eyebrow="Bookings"
        title="Reservations"
        description="Guest reservations ledger. History stays visible even while suspended; writes need an active entitlement."
        action={
          <Button onClick={() => setResOpen(true)} disabled={!writable}>
            <Plus className="mr-2 h-4 w-4" /> New reservation
          </Button>
        }
        notice={
          mod?.status === "SUSPENDED" ? (
            <Card className="border-destructive/50">
              <CardContent className="pt-4 text-sm">
                Bookings is suspended — renew to keep accepting changes. History below is read-only.{" "}
                <a className="underline" href="/admin/settings">Go to payment</a>
              </CardContent>
            </Card>
          ) : mod?.status === "GRACE" ? (
            <Card className="border-amber-500/50">
              <CardContent className="pt-4 text-sm">
                Grace period: writes still allowed. Renew soon to avoid suspension.
              </CardContent>
            </Card>
          ) : null
        }
      />

      <Card>
        <CardHeader><CardTitle>Ledger</CardTitle></CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex flex-col gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
          ) : upcoming.length === 0 ? (
            <Empty>
              <EmptyHeader><CalendarCheck className="h-8 w-8" /></EmptyHeader>
              <EmptyContent>
                <EmptyTitle>No reservations yet</EmptyTitle>
                <EmptyDescription>Create the first reservation or add guests and slots below.</EmptyDescription>
              </EmptyContent>
            </Empty>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>When</TableHead>
                    <TableHead>Guest</TableHead>
                    <TableHead>Party</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {upcoming.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="whitespace-nowrap">{fmtDateTime(r.scheduledAt)}</TableCell>
                      <TableCell>{r.guest.name}{r.guest.phone ? ` · ${r.guest.phone}` : ""}</TableCell>
                      <TableCell>{r.partySize}</TableCell>
                      <TableCell><Badge variant="secondary">{r.status}</Badge></TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          {NEXT[r.status].map((s) => (
                            <Button key={s} size="sm" variant="outline" disabled={!writable} onClick={() => transition(r.id, s)}>
                              {s === "NO_SHOW" ? "No-show" : s.charAt(0) + s.slice(1).toLowerCase()}
                            </Button>
                          ))}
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

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Public booking link</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <Label htmlFor="pub-enabled">Accept online bookings</Label>
              <Switch id="pub-enabled" checked={pubEnabled} disabled={!writable} onCheckedChange={setPubEnabled} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Link slug</Label>
              <Input
                value={pubSlug}
                disabled={!writable}
                placeholder="e.g. fonda-mexican"
                onChange={(e) => setPubSlug(e.target.value)}
              />
            </div>
            {pubEnabled && pubSlug ? (
              <p className="text-sm">
                Live at{" "}
                <a className="underline" href={`/book/${pubSlug}`} target="_blank" rel="noreferrer">
                  /book/{pubSlug}
                </a>
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">Turn on and save to publish the guest link.</p>
            )}
            <div><Button size="sm" onClick={savePublicLink} disabled={pubSaving || !writable}>Save link</Button></div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Guests</CardTitle>
            <Button size="sm" variant="outline" disabled={!writable} onClick={() => setGuestOpen(true)}>
              <Plus className="mr-1 h-3 w-3" /> Add
            </Button>
          </CardHeader>
          <CardContent>
            {guests.length === 0 ? (
              <p className="text-sm text-muted-foreground">No guests yet.</p>
            ) : (
              <Table>
                <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Contact</TableHead></TableRow></TableHeader>
                <TableBody>
                  {guests.map((g) => (
                    <TableRow key={g.id}>
                      <TableCell>{g.name}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{[g.phone, g.email].filter(Boolean).join(" · ") || "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Capacity slots</CardTitle>
            <Button size="sm" variant="outline" disabled={!writable} onClick={() => setSlotOpen(true)}>
              <Plus className="mr-1 h-3 w-3" /> Add
            </Button>
          </CardHeader>
          <CardContent>
            {slots.length === 0 ? (
              <p className="text-sm text-muted-foreground">No slots yet. Reservations work without slots; add slots to enforce capacity.</p>
            ) : (
              <Table>
                <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Time</TableHead><TableHead>Capacity</TableHead></TableRow></TableHeader>
                <TableBody>
                  {slots.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell>{new Date(s.date).toLocaleDateString("en-AU", { day: "2-digit", month: "short" })}</TableCell>
                      <TableCell>{fmtMinutes(s.startMinutes)}</TableCell>
                      <TableCell>{s.capacity}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={resOpen} onOpenChange={setResOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>New reservation</DialogTitle></DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label>Guest</Label>
              <Select value={resForm.guestId} onValueChange={(v) => setResForm((f) => ({ ...f, guestId: v }))}>
                <SelectTrigger><SelectValue placeholder="Select guest" /></SelectTrigger>
                <SelectContent>
                  {guests.map((g) => <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <Label>Party size</Label>
                <Input type="number" min={1} value={resForm.partySize} onChange={(e) => setResForm((f) => ({ ...f, partySize: e.target.value }))} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>Date & time</Label>
                <Input type="datetime-local" value={resForm.scheduledAt} onChange={(e) => setResForm((f) => ({ ...f, scheduledAt: e.target.value }))} />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Slot (optional)</Label>
              <Select value={resForm.slotId || "none"} onValueChange={(v) => setResForm((f) => ({ ...f, slotId: v === "none" ? "" : v }))}>
                <SelectTrigger><SelectValue placeholder="No slot" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No slot</SelectItem>
                  {slots.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {new Date(s.date).toLocaleDateString("en-AU", { day: "2-digit", month: "short" })} {fmtMinutes(s.startMinutes)} · cap {s.capacity}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Notes</Label>
              <Input value={resForm.notes} onChange={(e) => setResForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Optional" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResOpen(false)}>Cancel</Button>
            <Button onClick={createReservation} disabled={saving || !writable}>Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={guestOpen} onOpenChange={setGuestOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>New guest</DialogTitle></DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5"><Label>Name</Label><Input value={guestForm.name} onChange={(e) => setGuestForm((f) => ({ ...f, name: e.target.value }))} /></div>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5"><Label>Phone</Label><Input value={guestForm.phone} onChange={(e) => setGuestForm((f) => ({ ...f, phone: e.target.value }))} /></div>
              <div className="flex flex-col gap-1.5"><Label>Email</Label><Input value={guestForm.email} onChange={(e) => setGuestForm((f) => ({ ...f, email: e.target.value }))} /></div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setGuestOpen(false)}>Cancel</Button>
            <Button onClick={createGuest} disabled={saving || !writable}>Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={slotOpen} onOpenChange={setSlotOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>New capacity slot</DialogTitle></DialogHeader>
          <div className="grid grid-cols-3 gap-4">
            <div className="flex flex-col gap-1.5"><Label>Date</Label><Input type="date" value={slotForm.date} onChange={(e) => setSlotForm((f) => ({ ...f, date: e.target.value }))} /></div>
            <div className="flex flex-col gap-1.5"><Label>Time</Label><Input type="time" value={slotForm.time} onChange={(e) => setSlotForm((f) => ({ ...f, time: e.target.value }))} /></div>
            <div className="flex flex-col gap-1.5"><Label>Capacity</Label><Input type="number" min={1} value={slotForm.capacity} onChange={(e) => setSlotForm((f) => ({ ...f, capacity: e.target.value }))} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSlotOpen(false)}>Cancel</Button>
            <Button onClick={createSlot} disabled={saving || !writable}>Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
