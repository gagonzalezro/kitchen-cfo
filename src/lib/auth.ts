// src/lib/auth.ts
// Kitchen CFO AI-v2 — Neon Auth (Better Auth) Server SDK
// V1: Founder-only access. Cookie-based sessions.
//
// SETUP REQUIRED: Configure Neon Auth in Neon Console.
// Set BETTER_AUTH_SECRET and NEON_AUTH_BASE_URL in .env.local
// See: Addendum Técnico Neon §2.4

import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma } from "@/lib/db";

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  emailAndPassword: {
    enabled: true,
  },
  secret: process.env.BETTER_AUTH_SECRET!,
  baseURL: process.env.NEON_AUTH_BASE_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  trustedOrigins: [
    process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  ],
});

export type Session = typeof auth.$Infer.Session;
