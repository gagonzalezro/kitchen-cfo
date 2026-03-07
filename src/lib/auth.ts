// src/lib/auth.ts
// Kitchen CFO AI-v2 — Neon Auth Server SDK
// Managed Better Auth via Neon. Users stored in neon_auth schema.
// NEON_AUTH_BASE_URL = Auth URL from Neon Console → Auth → Configuration

import { createNeonAuth } from "@neondatabase/auth/next/server";

export const auth = createNeonAuth({
  baseUrl: process.env.NEON_AUTH_BASE_URL!,
  cookies: {
    secret: process.env.NEON_AUTH_COOKIE_SECRET!,
  },
});

export type Session = Awaited<ReturnType<typeof auth.getSession>>["data"];
