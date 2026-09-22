// src/lib/auth.ts
// Kitchen CFO AI-v2 — Neon Auth Server SDK
// Managed Better Auth via Neon. Users stored in neon_auth schema.
// DEV_AUTH_BYPASS=true → mock auth for local dev (no Neon Auth server needed)

import { createNeonAuth } from "@neondatabase/auth/next/server";
import { NextResponse } from "next/server";
import { isDevAuthBypass } from "@/lib/dev-bypass";

const isDevBypass = isDevAuthBypass();

const DEV_SESSION = {
  data: {
    user: { id: "dev-user", email: "founder@kitchencfo.app", name: "Dev User", restaurantId: "fonda-mexican-seed" },
  },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const devAuth: any = {
  getSession: async () => DEV_SESSION,
  middleware: () => () => NextResponse.next(),
  handler: () => ({
    GET: async () => NextResponse.json(DEV_SESSION),
    POST: async () => NextResponse.json({ ok: true }),
  }),
};

export const auth = isDevBypass
  ? devAuth
  : createNeonAuth({
      baseUrl: process.env.NEON_AUTH_BASE_URL!,
      cookies: { secret: process.env.NEON_AUTH_COOKIE_SECRET! },
    });

export type Session = {
  user: { id: string; email: string; name: string };
} | null;
