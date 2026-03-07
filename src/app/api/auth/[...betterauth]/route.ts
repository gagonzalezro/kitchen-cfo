// src/app/api/auth/[...betterauth]/route.ts
// Kitchen CFO AI-v2 — Better Auth catch-all route
// Handles all auth endpoints: /api/auth/sign-in, /api/auth/sign-out, etc.

import { auth } from "@/lib/auth";
import { toNextJsHandler } from "better-auth/next-js";

export const { GET, POST } = toNextJsHandler(auth);
