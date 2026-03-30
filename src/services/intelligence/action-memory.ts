import type {
  ActionMemory,
  ActionMemoryKind,
  ActionMemoryStatus,
  Prisma,
} from "@prisma/client";
import { getOptionalPrismaDelegate, missingPrismaClientError } from "@/lib/prisma-compat";
import { toActionMemorySnapshot } from "@/services/intelligence/shared";

export interface UpsertActionMemoryInput {
  restaurantId: string;
  kind: ActionMemoryKind;
  memoryKey: string;
  title: string;
  entityId?: string | null;
  entityName: string;
  impactAud?: number;
  occurrences?: number;
  firstSeenWeek?: string | null;
  lastSeenWeek?: string | null;
  note?: string | null;
  metadata?: Prisma.InputJsonValue | null;
}

export async function listActionMemories(
  restaurantId: string,
  kind?: ActionMemoryKind,
) {
  const actionMemory = getOptionalPrismaDelegate<{
    findMany: (args: unknown) => Promise<ActionMemory[]>;
  }>("actionMemory", "Action Memory");

  if (!actionMemory?.findMany) {
    return [];
  }

  const rows = await actionMemory.findMany({
    where: {
      restaurantId,
      ...(kind ? { kind } : {}),
    },
    orderBy: [{ updatedAt: "desc" }],
  });

  return rows.map(toActionMemorySnapshot);
}

export async function upsertActionMemory(input: UpsertActionMemoryInput) {
  const actionMemory = getOptionalPrismaDelegate<{
    upsert: (args: unknown) => Promise<ActionMemory>;
  }>("actionMemory", "Action Memory");

  if (!actionMemory?.upsert) {
    throw missingPrismaClientError("Action Memory");
  }

  const row = await actionMemory.upsert({
    where: {
      restaurantId_memoryKey: {
        restaurantId: input.restaurantId,
        memoryKey: input.memoryKey,
      },
    },
    update: {
      title: input.title,
      entityId: input.entityId ?? null,
      entityName: input.entityName,
      impactAud: input.impactAud ?? 0,
      occurrences: input.occurrences ?? 1,
      firstSeenWeek: input.firstSeenWeek ? new Date(input.firstSeenWeek) : null,
      lastSeenWeek: input.lastSeenWeek ? new Date(input.lastSeenWeek) : null,
      note: input.note ?? null,
      metadata: input.metadata ?? undefined,
    },
    create: {
      restaurantId: input.restaurantId,
      kind: input.kind,
      memoryKey: input.memoryKey,
      title: input.title,
      entityId: input.entityId ?? null,
      entityName: input.entityName,
      impactAud: input.impactAud ?? 0,
      occurrences: input.occurrences ?? 1,
      firstSeenWeek: input.firstSeenWeek ? new Date(input.firstSeenWeek) : null,
      lastSeenWeek: input.lastSeenWeek ? new Date(input.lastSeenWeek) : null,
      note: input.note ?? null,
      metadata: input.metadata ?? undefined,
    },
  });

  return toActionMemorySnapshot(row);
}

export async function updateActionMemoryStatus(params: {
  restaurantId: string;
  id: string;
  status: ActionMemoryStatus;
  note?: string | null;
}) {
  const actionMemory = getOptionalPrismaDelegate<{
    findFirst: (args: unknown) => Promise<{ id: string } | null>;
    update: (args: unknown) => Promise<ActionMemory>;
  }>("actionMemory", "Action Memory");

  if (!actionMemory?.findFirst || !actionMemory?.update) {
    throw missingPrismaClientError("Action Memory");
  }

  const existing = await actionMemory.findFirst({
    where: { id: params.id, restaurantId: params.restaurantId },
    select: { id: true },
  });

  if (!existing) {
    throw new Error("Action memory entry not found");
  }

  const row = await actionMemory.update({
    where: { id: params.id },
    data: {
      status: params.status,
      ...(params.note !== undefined ? { note: params.note } : {}),
    },
  });

  return toActionMemorySnapshot(row);
}
