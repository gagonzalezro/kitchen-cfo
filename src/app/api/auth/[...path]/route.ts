// src/app/api/auth/[...path]/route.ts
// Kitchen CFO AI-v2 — Neon Auth catch-all route
//
// Normalizes the Origin header to NEXT_PUBLIC_APP_URL before proxying to Neon Auth.
// Without this, sign-out (and other auth calls) fail with 403 when accessed from
// Vercel preview URLs, because Neon Auth validates Origin against the configured app URL.

import { auth } from "@/lib/auth";
import { NextRequest } from "next/server";

const handlers = auth.handler();

async function withNormalizedOrigin(req: NextRequest): Promise<NextRequest> {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl) return req;

  const h = new Headers(req.headers);
  h.set("origin", appUrl);

  if (req.method === "GET" || req.method === "HEAD" || req.method === "DELETE") {
    return new NextRequest(req.url, { method: req.method, headers: h });
  }

  // For POST/PUT/PATCH: consume body first, then re-create request with normalized origin
  const body = await req.text();
  return new NextRequest(req.url, {
    method: req.method,
    headers: h,
    body: body || undefined,
  });
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return handlers.GET(await withNormalizedOrigin(req), ctx);
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return handlers.POST(await withNormalizedOrigin(req), ctx);
}

export async function PUT(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return handlers.PUT(await withNormalizedOrigin(req), ctx);
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return handlers.DELETE(await withNormalizedOrigin(req), ctx);
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return handlers.PATCH(await withNormalizedOrigin(req), ctx);
}
