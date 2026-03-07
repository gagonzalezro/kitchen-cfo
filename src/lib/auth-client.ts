// src/lib/auth-client.ts
// Kitchen CFO AI-v2 — Neon Auth (Better Auth) Client SDK
// Used in browser/client components for sign-in/sign-out.

import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  baseURL: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
});

export const { signIn, signOut, useSession } = authClient;
