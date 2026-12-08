import { z } from "zod";

const positivePage = z.coerce.number().int().min(1).max(100_000).default(1);

export function parsePage(value: string | null): number | null {
  const parsed = positivePage.safeParse(value ?? undefined);
  return parsed.success ? parsed.data : null;
}

export const HISTORY_PAGE_SIZE = 20;
