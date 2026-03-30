// src/lib/db.ts
// Kitchen CFO AI-v2 — Prisma Client Singleton
// DB_MODE=neon  → PrismaNeon adapter (HTTP, serverless-safe) for Vercel
// DB_MODE=local → standard PrismaClient (TCP) for local PostgreSQL

import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";

const globalForPrisma = global as unknown as { prisma: PrismaClient };

function createPrismaClient() {
  if (process.env.DB_MODE === "neon") {
    const adapter = new PrismaNeon({ connectionString: process.env.DATABASE_URL! });
    return new PrismaClient({ adapter });
  }
  return new PrismaClient();
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
