// src/lib/db.ts
// Kitchen CFO AI-v2 — Prisma Client Singleton
// Uses Neon serverless driver adapter for Vercel compatibility.
// Pooled connection (DATABASE_URL) for runtime.
// Direct connection (DIRECT_URL) is for CLI only (prisma migrate).

import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";

const globalForPrisma = global as unknown as { prisma: PrismaClient };

function createPrismaClient() {
  const adapter = new PrismaNeon({ connectionString: process.env.DATABASE_URL! });
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
