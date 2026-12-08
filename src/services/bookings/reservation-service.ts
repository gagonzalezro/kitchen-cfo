// src/services/bookings/reservation-service.ts
// Kitchen CFO — Bookings service (Guests, CapacitySlots, Reservations + ledger).
// Tenant isolation: every write is scoped by restaurantId (updateMany pattern).
// Writes never touch WeeklyReport.metricsJson (financial domain is read-only here).

import type { ReservationActor, ReservationStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getModuleStatus } from "@/services/bookings/module-guard";
import {
  assertReservationCreateAllowed,
  getModuleAccess,
  requireModuleWrite,
} from "@/services/modules/module-access-service";
import {
  DEFAULT_BOOKING_RULES,
  canCancelAt,
  isWithinAdvanceWindow,
  shouldAutoConfirm,
  type BookingRules,
} from "@/domain/bookings/booking-rules";
import {
  allowedTransitions,
  canTransition,
  type ReservationStatusValue,
} from "@/domain/bookings/reservation-transitions";

export class BookingsError extends Error {
  public status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "BookingsError";
    this.status = status;
  }
}

export class BookingsNotFoundError extends BookingsError {
  constructor(message = "Not found") {
    super(message, 404);
    this.name = "BookingsNotFoundError";
  }
}

// ── Booking settings ─────────────────────────────────────────────────────────

export async function getBookingSettings(restaurantId: string): Promise<BookingRules & { id: string | null; publicEnabled: boolean; publicSlug: string | null }> {
  const row = await prisma.bookingSettings.findUnique({ where: { restaurantId } });
  if (!row) return { ...DEFAULT_BOOKING_RULES, id: null, publicEnabled: false, publicSlug: null };
  return {
    id: row.id,
    slotIntervalMin: row.slotIntervalMin,
    slotCapacity: row.slotCapacity,
    turnTimeMin: row.turnTimeMin,
    maxPartySize: row.maxPartySize,
    minPartySize: row.minPartySize,
    minAdvanceHours: row.minAdvanceHours,
    maxAdvanceDays: row.maxAdvanceDays,
    cancelCutoffHours: row.cancelCutoffHours,
    autoConfirmUpTo: row.autoConfirmUpTo,
    publicEnabled: row.publicEnabled,
    publicSlug: row.publicSlug,
  };
}

export async function updateBookingSettings(
  restaurantId: string,
  input: Partial<BookingRules> & { publicEnabled?: boolean; publicSlug?: string | null }
) {
  for (const [key, value] of Object.entries(input)) {
    if (key === "publicEnabled" || key === "publicSlug") continue;
    if (value !== undefined && (!Number.isInteger(value) || (value as number) < 0)) {
      throw new BookingsError(`Invalid ${key}: must be a non-negative integer`);
    }
  }

  const { publicEnabled, publicSlug, ...rules } = input;
  const checkLimits = (limits: Pick<BookingRules, "minPartySize" | "maxPartySize" | "minAdvanceHours" | "maxAdvanceDays">) => {
    if (limits.minPartySize > limits.maxPartySize) throw new BookingsError("Minimum party size cannot exceed maximum party size");
    if (limits.minAdvanceHours > limits.maxAdvanceDays * 24) throw new BookingsError("Minimum advance cannot exceed maximum advance");
  };
  // Reject contradictory complete pairs before accessing the database.
  if (rules.minPartySize !== undefined && rules.maxPartySize !== undefined && rules.minPartySize > rules.maxPartySize)
    throw new BookingsError("Minimum party size cannot exceed maximum party size");
  if (rules.minAdvanceHours !== undefined && rules.maxAdvanceDays !== undefined && rules.minAdvanceHours > rules.maxAdvanceDays * 24)
    throw new BookingsError("Minimum advance cannot exceed maximum advance");

  const slug = publicSlug == null ? undefined : publicSlug.trim().toLowerCase();
  if (slug !== undefined && !/^[a-z0-9-]{4,60}$/.test(slug)) {
    throw new BookingsError("Slug must be 4–60 chars: lowercase letters, numbers, hyphens");
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const current = await tx.bookingSettings.findUnique({ where: { restaurantId } });
      checkLimits({
        minPartySize: rules.minPartySize ?? current?.minPartySize ?? DEFAULT_BOOKING_RULES.minPartySize,
        maxPartySize: rules.maxPartySize ?? current?.maxPartySize ?? DEFAULT_BOOKING_RULES.maxPartySize,
        minAdvanceHours: rules.minAdvanceHours ?? current?.minAdvanceHours ?? DEFAULT_BOOKING_RULES.minAdvanceHours,
        maxAdvanceDays: rules.maxAdvanceDays ?? current?.maxAdvanceDays ?? DEFAULT_BOOKING_RULES.maxAdvanceDays,
      });
      if (slug !== undefined) {
        const taken = await tx.bookingSettings.findFirst({
          where: { publicSlug: slug, restaurantId: { not: restaurantId } },
          select: { restaurantId: true },
        });
        if (taken) throw new BookingsError("That link is already taken", 409);
      }
      const publicChanges = slug !== undefined
        ? { publicEnabled: publicEnabled ?? true, publicSlug: slug }
        : publicEnabled !== undefined ? { publicEnabled } : {};
      return tx.bookingSettings.upsert({
        where: { restaurantId },
        update: { ...rules, ...publicChanges },
        create: { restaurantId, ...DEFAULT_BOOKING_RULES, ...rules, ...publicChanges },
      });
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2034") {
      throw new BookingsError("Booking settings changed concurrently. Please try again.", 409);
    }
    throw error;
  }
}

// ── Guests ───────────────────────────────────────────────────────────────────

export interface GuestInput {
  name: string;
  email?: string | null;
  phone?: string | null;
  notes?: string | null;
}

export function listGuests(restaurantId: string) {
  return prisma.guest.findMany({
    where: { restaurantId },
    orderBy: [{ name: "asc" }],
  });
}

export async function createGuest(restaurantId: string, input: GuestInput) {
  const name = input.name.trim();
  if (!name) throw new BookingsError("Guest name is required");
  return prisma.guest.create({
    data: {
      restaurantId,
      name,
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      notes: input.notes?.trim() || null,
    },
  });
}

async function requireGuest(restaurantId: string, guestId: string) {
  const guest = await prisma.guest.findFirst({ where: { id: guestId, restaurantId } });
  if (!guest) throw new BookingsNotFoundError("Guest not found for this restaurant");
  return guest;
}

// ── Capacity slots ───────────────────────────────────────────────────────────

export interface SlotInput {
  date: Date; // UTC-midnight day
  startMinutes: number; // minutes since local midnight
  capacity: number;
}

export function listSlots(restaurantId: string, from: Date, to: Date) {
  return prisma.capacitySlot.findMany({
    where: { restaurantId, date: { gte: from, lte: to } },
    orderBy: [{ date: "asc" }, { startMinutes: "asc" }],
  });
}

export async function createSlot(restaurantId: string, input: SlotInput) {
  if (!Number.isInteger(input.startMinutes) || input.startMinutes < 0 || input.startMinutes >= 1440) {
    throw new BookingsError("startMinutes must be 0–1439");
  }
  if (!Number.isInteger(input.capacity) || input.capacity <= 0) {
    throw new BookingsError("capacity must be a positive integer");
  }
  try {
    return await prisma.capacitySlot.create({ data: { restaurantId, ...input } });
  } catch (error) {
    if (isUniqueError(error)) {
      throw new BookingsError("A slot already exists at that date and time", 409);
    }
    throw error;
  }
}

/** Active holds (PENDING + CONFIRMED) against a slot's capacity. */
export async function slotUsage(restaurantId: string, slotId: string) {
  const slot = await prisma.capacitySlot.findFirst({ where: { id: slotId, restaurantId } });
  if (!slot) throw new BookingsNotFoundError("Slot not found for this restaurant");
  const agg = await prisma.reservation.aggregate({
    where: { restaurantId, slotId, status: { in: ["PENDING", "CONFIRMED"] } },
    _sum: { partySize: true },
    _count: true,
  });
  return { slot, held: agg._sum.partySize ?? 0, holds: agg._count };
}

// ── Reservations ─────────────────────────────────────────────────────────────

export interface ReservationInput {
  guestId: string;
  partySize: number;
  scheduledAt: Date;
  slotId?: string | null;
  notes?: string | null;
  createdBy?: ReservationActor;
}

export function listReservations(
  restaurantId: string,
  opts: { from?: Date; to?: Date; status?: ReservationStatus } = {}
) {
  return prisma.reservation.findMany({
    where: {
      restaurantId,
      ...(opts.from || opts.to
        ? { scheduledAt: { ...(opts.from ? { gte: opts.from } : {}), ...(opts.to ? { lte: opts.to } : {}) } }
        : {}),
      ...(opts.status ? { status: opts.status } : {}),
    },
    include: {
      guest: { select: { id: true, name: true, email: true, phone: true } },
      slot: { select: { id: true, date: true, startMinutes: true, capacity: true } },
    },
    orderBy: [{ scheduledAt: "asc" }],
  });
}

export async function createReservation(
  restaurantId: string,
  input: ReservationInput,
  now: Date = new Date()
) {
  // E02: new reservations need an active module, not just generic canWrite
  // (which stays true while paused for shared entry). Re-checked here, just
  // before the effect — not only when the request/job was enqueued.
  await assertReservationCreateAllowed(restaurantId, "BOOKINGS");
  const rules = await getBookingSettings(restaurantId);
  const { guestId, partySize, scheduledAt } = input;
  const createdBy = input.createdBy ?? "STAFF";

  await requireGuest(restaurantId, guestId);

  if (!Number.isInteger(partySize) || partySize < rules.minPartySize || partySize > rules.maxPartySize) {
    throw new BookingsError(`partySize must be ${rules.minPartySize}–${rules.maxPartySize}`);
  }
  if (Number.isNaN(scheduledAt.getTime())) throw new BookingsError("Invalid scheduledAt");
  if (!isWithinAdvanceWindow(scheduledAt, now, rules)) {
    throw new BookingsError(
      `scheduledAt must be ${rules.minAdvanceHours}h–${rules.maxAdvanceDays}d in advance`
    );
  }

  const slotId: string | null = input.slotId ?? null;
  if (slotId) {    const { slot, held } = await slotUsage(restaurantId, slotId);
    if (!slot.isActive) throw new BookingsError("Slot is not active");
    if (held + partySize > slot.capacity) {
      throw new BookingsError(`Slot full: ${held}/${slot.capacity} held`, 409);
    }
  }

  const status: ReservationStatus = shouldAutoConfirm(partySize, rules) ? "CONFIRMED" : "PENDING";

  return prisma.$transaction(async (tx) => {
    const reservation = await tx.reservation.create({
      data: {
        restaurantId,
        guestId,
        slotId,
        partySize,
        status,
        scheduledAt,
        createdBy,
        notes: input.notes?.trim() || null,
      },
      include: { guest: true, slot: true },
    });
    await tx.reservationEvent.create({
      data: {
        restaurantId,
        reservationId: reservation.id,
        fromStatus: null,
        toStatus: status,
        actor: createdBy,
        reason: "created",
      },
    });
    return reservation;
  });
}

export interface TransitionInput {
  toStatus: ReservationStatusValue;
  actor: ReservationActor;
  reason?: string | null;
}

export async function transitionReservation(
  restaurantId: string,
  id: string,
  input: TransitionInput,
  now: Date = new Date()
) {
  await requireModuleWrite(restaurantId, "BOOKINGS");
  // D02: while paused, existing reservations stay human-managed (STAFF) so
  // guests are never left unattended; GUEST/AGENT transitions are blocked.
  // Suspended/uncontracted still deny everyone via requireModuleWrite above.
  if (input.actor !== "STAFF") {
    const access = await getModuleAccess(restaurantId, "BOOKINGS");
    if (!access.canRunAutomation) {
      throw new BookingsError(
        "Reservation changes are unavailable while bookings are paused — contact staff",
        403,
      );
    }
  }
  const current = await prisma.reservation.findFirst({ where: { id, restaurantId } });
  if (!current) throw new BookingsNotFoundError("Reservation not found");

  const from = current.status as ReservationStatusValue;
  if (!canTransition(from, input.toStatus)) {
    throw new BookingsError(
      `Cannot move ${from} → ${input.toStatus} (allowed: ${allowedTransitions(from).join(", ") || "none"})`,
      409
    );
  }

  // Cutoff enforced for guest/agent cancellations; staff may always intervene.
  if (input.toStatus === "CANCELLED" && (input.actor === "GUEST" || input.actor === "AGENT")) {
    const rules = await getBookingSettings(restaurantId);
    if (!canCancelAt(current.scheduledAt, now, rules)) {
      throw new BookingsError(
        `Cancellation cutoff passed (${rules.cancelCutoffHours}h before) — ask staff`,
        409
      );
    }
  }

  const updated = await prisma.reservation.updateMany({
    where: { id, restaurantId, status: current.status },
    data: { status: input.toStatus },
  });
  if (updated.count === 0) throw new BookingsError("Reservation changed concurrently — retry", 409);

  await prisma.reservationEvent.create({
    data: {
      restaurantId,
      reservationId: id,
      fromStatus: current.status,
      toStatus: input.toStatus,
      actor: input.actor,
      reason: input.reason?.trim() || null,
    },
  });

  return prisma.reservation.findUnique({
    where: { id },
    include: { guest: true, slot: true },
  });
}

export function listReservationEvents(restaurantId: string, reservationId: string) {
  return prisma.reservationEvent.findMany({
    where: { restaurantId, reservationId },
    orderBy: [{ createdAt: "asc" }],
  });
}

// ── Public booking link (no auth; resolved by slug) ──────────────────────────
// Suspended modules show the link as unavailable (writes required to book).

export interface PublicContext {
  restaurantId: string;
  restaurantName: string;
  rules: BookingRules;
}

export async function resolvePublicBooking(slug: string): Promise<PublicContext> {
  const settings = await prisma.bookingSettings.findUnique({
    where: { publicSlug: slug.trim().toLowerCase() },
  });
  if (!settings || !settings.publicEnabled) {
    throw new BookingsNotFoundError("Online booking is not available");
  }
  const mod = await getModuleStatus(settings.restaurantId, "BOOKINGS");
  if (!mod.canWrite) {
    throw new BookingsError("Online booking is currently unavailable", 403);
  }
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: settings.restaurantId },
    select: { name: true },
  });
  if (!restaurant) throw new BookingsNotFoundError("Online booking is not available");
  return {
    restaurantId: settings.restaurantId,
    restaurantName: restaurant.name,
    rules: {
      slotIntervalMin: settings.slotIntervalMin,
      slotCapacity: settings.slotCapacity,
      turnTimeMin: settings.turnTimeMin,
      maxPartySize: settings.maxPartySize,
      minPartySize: settings.minPartySize,
      minAdvanceHours: settings.minAdvanceHours,
      maxAdvanceDays: settings.maxAdvanceDays,
      cancelCutoffHours: settings.cancelCutoffHours,
      autoConfirmUpTo: settings.autoConfirmUpTo,
    },
  };
}

export interface SlotAvailability {
  id: string;
  startMinutes: number;
  capacity: number;
  remaining: number;
}

export async function publicAvailability(restaurantId: string, date: Date) {
  const slots = await prisma.capacitySlot.findMany({
    where: { restaurantId, date, isActive: true },
    orderBy: [{ startMinutes: "asc" }],
  });
  if (slots.length === 0) return { slots: [] as SlotAvailability[] };
  const usage = await prisma.reservation.groupBy({
    by: ["slotId"],
    where: { restaurantId, slotId: { in: slots.map((s) => s.id) }, status: { in: ["PENDING", "CONFIRMED"] } },
    _sum: { partySize: true },
  });
  const heldBySlot = new Map(usage.map((u) => [u.slotId, u._sum.partySize ?? 0]));
  return {
    slots: slots.map((s) => ({
      id: s.id,
      startMinutes: s.startMinutes,
      capacity: s.capacity,
      remaining: Math.max(0, s.capacity - (heldBySlot.get(s.id) ?? 0)),
    })),
  };
}

export interface PublicReservationInput {
  name: string;
  email?: string | null;
  phone?: string | null;
  partySize: number;
  slotId?: string | null;
  scheduledAt?: Date | null;
  notes?: string | null;
}

export async function publicCreateReservation(
  ctx: PublicContext,
  input: PublicReservationInput,
  now: Date = new Date()
) {
  const name = input.name.trim();
  if (!name) throw new BookingsError("Name is required");
  const email = input.email?.trim() || null;
  const phone = input.phone?.trim() || null;
  if (!email && !phone) throw new BookingsError("Phone or email is required");

  // E02: fail before creating the guest row so a rejected public booking
  // leaves no orphan Guest/Reservation/Event rows behind.
  await assertReservationCreateAllowed(ctx.restaurantId, "BOOKINGS");

  // Returning guest? match by phone first, then email.
  let guest = phone
    ? await prisma.guest.findFirst({ where: { restaurantId: ctx.restaurantId, phone } })
    : null;
  if (!guest && email) {
    guest = await prisma.guest.findFirst({ where: { restaurantId: ctx.restaurantId, email } });
  }
  if (!guest) {
    guest = await createGuest(ctx.restaurantId, { name, email, phone });
  }

  let scheduledAt = input.scheduledAt ?? null;
  if (input.slotId) {
    const slot = await prisma.capacitySlot.findFirst({
      where: { id: input.slotId, restaurantId: ctx.restaurantId },
    });
    if (!slot || !slot.isActive) throw new BookingsError("That time is no longer available", 409);
    scheduledAt = new Date(slot.date.getTime() + slot.startMinutes * 60_000);
  }
  if (!scheduledAt || Number.isNaN(scheduledAt.getTime())) {
    throw new BookingsError("Pick a date and time");
  }

  const reservation = await createReservation(
    ctx.restaurantId,
    {
      guestId: guest.id,
      partySize: input.partySize,
      scheduledAt,
      slotId: input.slotId ?? null,
      notes: input.notes ?? null,
      createdBy: "GUEST",
    },
    now
  );
  return reservation;
}

export async function publicGetReservation(ctx: PublicContext, manageToken: string) {
  const reservation = await prisma.reservation.findFirst({
    where: { restaurantId: ctx.restaurantId, manageToken },
    include: {
      guest: { select: { name: true } },
      slot: { select: { date: true, startMinutes: true } },
    },
  });
  if (!reservation) throw new BookingsNotFoundError("Reservation not found");
  return reservation;
}

export async function publicCancelReservation(
  ctx: PublicContext,
  manageToken: string,
  now: Date = new Date()
) {
  const reservation = await publicGetReservation(ctx, manageToken);
  return transitionReservation(
    ctx.restaurantId,
    reservation.id,
    { toStatus: "CANCELLED", actor: "GUEST", reason: "cancelled by guest" },
    now
  );
}

function isUniqueError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: string }).code === "P2002"
  );
}
