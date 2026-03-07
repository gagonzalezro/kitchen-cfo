// src/lib/auth-client.ts
// Kitchen CFO AI-v2 — Neon Auth Client SDK
// Used in browser/client components for sign-in/sign-out/session.

"use client";

import { createAuthClient } from "@neondatabase/auth/next";

export const authClient = createAuthClient();

export const { signIn, signOut, useSession } = authClient;
