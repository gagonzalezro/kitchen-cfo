// src/app/api/auth/[...betterauth]/route.ts
// Kitchen CFO AI-v2 — Neon Auth catch-all route

import { auth } from "@/lib/auth";

export const { GET, POST } = auth.handler();
