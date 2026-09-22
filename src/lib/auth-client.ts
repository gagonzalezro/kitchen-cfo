// src/lib/auth-client.ts
// Kitchen CFO AI-v2 — Neon Auth Client SDK
// NEXT_PUBLIC_DEV_AUTH_BYPASS=true → mock for local dev

"use client";

import { createAuthClient } from "@neondatabase/auth/next";
import { isDevAuthBypassClient } from "@/lib/dev-bypass";

const isDevBypass = isDevAuthBypassClient();

// Stable object — must be outside the hook so React sees the same reference every render.
// If this were inline `() => ({ data: {...} })`, every call would produce a new object,
// causing useEffect([session.data]) dependencies to fire on every render → infinite loop.
const DEV_SESSION = {
  data: { user: { id: "dev-user", email: "founder@kitchencfo.app", name: "Dev User", restaurantId: "fonda-mexican-seed" } },
  isPending: false,
  error: null,
} as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const devClient: any = {
  useSession: () => DEV_SESSION,
  signIn: { social: async () => console.warn("[DEV] signIn bypassed") },
  signOut: async () => { window.location.href = "/"; },
};

export const authClient = isDevBypass ? devClient : createAuthClient();

export const { signIn, signOut, useSession } = authClient;
