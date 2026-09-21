// src/lib/public-rate-limit.ts
// Best-effort per-IP limiter for public endpoints (per serverless instance).
// Pair with the Vercel WAF for a hard global limit. Pure + in-memory.

import type { NextRequest } from "next/server";

const hits = new Map<string, { count: number; resetAt: number }>();

export function clientIp(request: NextRequest): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "unknown";
}

/** Sliding-window check. Returns true when the caller is over the limit. */
export function isRateLimited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || now > entry.resetAt) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  entry.count += 1;
  return entry.count > max;
}

/** 30 requests / minute / IP — for public booking endpoints. */
export function publicBookingRateLimited(request: NextRequest): boolean {
  return isRateLimited(`book:${clientIp(request)}`, 30, 60_000);
}
