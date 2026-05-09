// src/lib/security-headers.ts
// Kitchen CFO AI-v2 — HTTP Security Headers
// Applied globally via middleware.ts.
// Covers auth routes, admin pages, and private APIs.

import type { NextResponse } from "next/server";

/**
 * Applies security headers to any NextResponse in-place.
 * Call this on every response that touches auth/admin surfaces.
 */
export function applySecurityHeaders(response: NextResponse): NextResponse {
  // Prevent clickjacking
  response.headers.set("X-Frame-Options", "DENY");

  // Prevent MIME sniffing
  response.headers.set("X-Content-Type-Options", "nosniff");

  // Strict referrer for auth and admin pages
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");

  // Minimal permissions policy — camera enabled for same-origin (mobile invoice scan)
  response.headers.set(
    "Permissions-Policy",
    "geolocation=(), camera=(self), microphone=()"
  );

  // HSTS (1 year) — only effective over HTTPS
  response.headers.set(
    "Strict-Transport-Security",
    "max-age=31536000; includeSubDomains"
  );

  // Content Security Policy
  // - default-src: self only
  // - script-src: self + nonce-less inline for Next.js hydration
  // - style-src: self + unsafe-inline (Tailwind)
  // - img-src: self + data URIs (charts, avatars)
  // - connect-src: self + Neon Auth base URL
  response.headers.set(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self'",
      "connect-src 'self'",
      "frame-ancestors 'none'",
    ].join("; ")
  );

  return response;
}

/**
 * Cache-Control header for API responses that must not be cached.
 * Use on any response containing user-specific or sensitive data.
 */
export function noCache(response: NextResponse): NextResponse {
  response.headers.set(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, proxy-revalidate"
  );
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Expires", "0");
  return response;
}
