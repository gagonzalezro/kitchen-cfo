// src/services/prep/prep-service.ts
// Kitchen CFO AI-v2 — Prep List service
// Item CRUD + daily task generation with feedback-based suggestions.

import type { PrepFeedback, PrepItemType, PrepTaskStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  suggestPrepQuantity,
  type PrepHistoryEntry,
} from "@/domain/prep/suggestPrepQuantity";

import { getModuleAccess } from "@/services/modules/module-access-service";

const HISTORY_PER_ITEM = 30;
const HISTORY_WINDOW_DAYS = 120;

export interface PrepItemInput {
  name: string;
  type: PrepItemType;
  ingredientId?: string | null;
  unitLabel: string;
  baseQty: number;
  station?: string | null;
  sortOrder?: number;
}

/** Resolves "today" (YYYY-MM-DD) in the restaurant's timezone as a UTC-midnight Date. */
export async function todayForRestaurant(restaurantId: string): Promise<Date> {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { timezone: true },
  });
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: restaurant?.timezone ?? "Australia/Sydney",
  }).format(new Date());
  return new Date(`${ymd}T00:00:00.000Z`);
}

export async function listPrepItems(restaurantId: string, includeInactive = false) {
  return prisma.prepItem.findMany({
    where: { restaurantId, ...(includeInactive ? {} : { isActive: true }) },
    include: { ingredient: { select: { id: true, name: true, baseUnit: true } } },
    orderBy: [{ station: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
  });
}

export async function createPrepItem(restaurantId: string, input: PrepItemInput) {
  return prisma.prepItem.create({
    data: { restaurantId, ...input },
  });
}

export async function updatePrepItem(
  restaurantId: string,
  id: string,
  input: Partial<PrepItemInput> & { isActive?: boolean }
) {
  // updateMany enforces tenant ownership without a prior fetch
  const result = await prisma.prepItem.updateMany({
    where: { id, restaurantId },
    data: input,
  });
  if (result.count === 0) throw new PrepNotFoundError("Prep item not found");
  return prisma.prepItem.findUnique({ where: { id } });
}

export async function deactivatePrepItem(restaurantId: string, id: string) {
  const result = await prisma.prepItem.updateMany({
    where: { id, restaurantId },
    data: { isActive: false },
  });
  if (result.count === 0) throw new PrepNotFoundError("Prep item not found");
}

export const softDeletePrepItem = deactivatePrepItem;

export class PrepNotFoundError extends Error {}

/**
 * Returns the prep tasks for a date, creating missing ones for every
 * active PrepItem with a freshly computed suggestion.
 */
export async function getTasksForDate(restaurantId: string, date: Date) {
  const items = await prisma.prepItem.findMany({
    where: { restaurantId, isActive: true },
    orderBy: [{ station: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
  });

  const existing = await prisma.prepTask.findMany({
    where: { restaurantId, date },
    select: { prepItemId: true },
  });
  const existingIds = new Set(existing.map((t) => t.prepItemId));
  const missing = items.filter((i) => !existingIds.has(i.id));

  const access = await getModuleAccess(restaurantId, "PREP");
  if (missing.length > 0 && access.canRunAutomation) {
    const windowStart = new Date(date);
    windowStart.setUTCDate(windowStart.getUTCDate() - HISTORY_WINDOW_DAYS);

    // One bulk query for all items' feedback history (Neon HTTP: avoid await loops)
    const feedbackTasks = await prisma.prepTask.findMany({
      where: {
        restaurantId,
        prepItemId: { in: missing.map((i) => i.id) },
        feedback: { not: null },
        date: { lt: date, gte: windowStart },
      },
      orderBy: { date: "desc" },
      select: {
        prepItemId: true,
        date: true,
        suggestedQty: true,
        plannedQty: true,
        feedback: true,
        feedbackQty: true,
      },
    });

    const historyByItem = new Map<string, PrepHistoryEntry[]>();
    for (const task of feedbackTasks) {
      const list = historyByItem.get(task.prepItemId) ?? [];
      if (list.length < HISTORY_PER_ITEM) {
        list.push({
          date: task.date,
          preparedQty: Number(task.plannedQty ?? task.suggestedQty),
          feedback: task.feedback as PrepFeedback,
          feedbackQty: task.feedbackQty != null ? Number(task.feedbackQty) : null,
        });
      }
      historyByItem.set(task.prepItemId, list);
    }

    const targetDayOfWeek = date.getUTCDay();
    await prisma.prepTask.createMany({
      data: missing.map((item) => ({
        restaurantId,
        prepItemId: item.id,
        date,
        suggestedQty: suggestPrepQuantity({
          baseQty: Number(item.baseQty),
          targetDayOfWeek,
          history: historyByItem.get(item.id) ?? [],
        }).toNumber(),
      })),
      skipDuplicates: true,
    });
  }

  return prisma.prepTask.findMany({
    where: { restaurantId, date, prepItem: { isActive: true } },
    include: {
      prepItem: {
        select: { id: true, name: true, type: true, unitLabel: true, station: true, sortOrder: true },
      },
    },
    orderBy: [
      { prepItem: { station: "asc" } },
      { prepItem: { sortOrder: "asc" } },
      { prepItem: { name: "asc" } },
    ],
  });
}

export interface PrepTaskUpdate {
  plannedQty?: number | null;
  status?: PrepTaskStatus;
  feedback?: PrepFeedback | null;
  feedbackQty?: number | null;
  notes?: string | null;
}

export async function updatePrepTask(
  restaurantId: string,
  id: string,
  update: PrepTaskUpdate
) {
  const completedAt =
    update.status === "DONE"
      ? new Date()
      : update.status === "PENDING"
        ? null
        : undefined;

  const result = await prisma.prepTask.updateMany({
    where: { id, restaurantId },
    data: { ...update, ...(completedAt !== undefined ? { completedAt } : {}) },
  });
  if (result.count === 0) throw new PrepNotFoundError("Prep task not found");

  return prisma.prepTask.findUnique({
    where: { id },
    include: {
      prepItem: {
        select: { id: true, name: true, type: true, unitLabel: true, station: true, sortOrder: true },
      },
    },
  });
}
