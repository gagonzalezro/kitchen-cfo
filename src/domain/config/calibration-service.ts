// src/domain/config/calibration-service.ts
// Thin service for recording per-restaurant threshold changes to CalibrationHistory.
// Centralises the "save + audit" pattern so routes don't call Prisma directly.

import { prisma } from "@/lib/db";

export interface CalibrationChange {
  field: string;
  oldValue: string | number;
  newValue: string | number;
  reason?: string;
}

/**
 * Records one or more field changes to CalibrationHistory.
 * Skips entries where oldValue === newValue (no-op guard).
 */
export async function recordCalibrations(
  restaurantId: string,
  changes: CalibrationChange[]
): Promise<void> {
  const toWrite = changes.filter(
    (c) => String(c.oldValue) !== String(c.newValue)
  );
  if (toWrite.length === 0) return;

  await prisma.calibrationHistory.createMany({
    data: toWrite.map((c) => ({
      restaurantId,
      field: c.field,
      oldValue: String(c.oldValue),
      newValue: String(c.newValue),
      reason: c.reason ?? "Updated via settings",
    })),
  });
}

/** Fetches the most recent calibration entries for a restaurant. */
export async function getCalibrationHistory(
  restaurantId: string,
  take = 50
) {
  return prisma.calibrationHistory.findMany({
    where: { restaurantId },
    orderBy: { changedAt: "desc" },
    take,
  });
}
