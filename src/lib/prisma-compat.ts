import { prisma } from "@/lib/db";

const warnedKeys = new Set<string>();

function warnMissingDelegateOnce(delegateName: string, feature: string) {
  const key = `${delegateName}:${feature}`;
  if (warnedKeys.has(key)) return;
  warnedKeys.add(key);
  console.warn(
    `[Prisma compat] Missing delegate "${delegateName}". ${feature} is running in compatibility mode. Run "npx prisma generate" and restart the dev server to enable full functionality.`,
  );
}

export function getOptionalPrismaDelegate<T extends object = Record<string, unknown>>(
  delegateName: string,
  feature: string,
): T | null {
  const delegate = (prisma as unknown as Record<string, unknown>)[delegateName];
  if (delegate && typeof delegate === "object") {
    return delegate as T;
  }

  warnMissingDelegateOnce(delegateName, feature);
  return null;
}

export function missingPrismaClientError(feature: string) {
  return new Error(
    `${feature} requires the latest Prisma client. Run "npx prisma generate" and restart the dev server.`,
  );
}
