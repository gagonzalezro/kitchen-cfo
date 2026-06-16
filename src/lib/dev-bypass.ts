// src/lib/dev-bypass.ts
// Kitchen CFO AI-v2 — Dev auth bypass gate.
//
// DEV_AUTH_BYPASS disables ALL authentication and grants FOUNDER_ADMIN.
// It must NEVER be active in a deployed/production environment, regardless
// of how the env var is set. This module is the single source of truth.

/**
 * True only when the dev bypass flag is set AND we are not running in a
 * production / Vercel deployment. In production this always returns false,
 * even if DEV_AUTH_BYPASS=true is mistakenly set in the environment.
 */
export function isDevAuthBypass(): boolean {
  if (process.env.DEV_AUTH_BYPASS !== "true") return false;

  // Hard block in any deployed environment.
  if (process.env.VERCEL) return false;

  // `next build` runs with NODE_ENV=production even locally — allow the build
  // phase (page-data collection imports route modules), but block any real
  // production runtime that is not the build itself.
  if (
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    return false;
  }

  return true;
}

/**
 * Client-side counterpart. Uses the NEXT_PUBLIC_ flag, but is compiled out
 * of production builds: NODE_ENV is "production" in `next build` output.
 */
export function isDevAuthBypassClient(): boolean {
  if (process.env.NEXT_PUBLIC_DEV_AUTH_BYPASS !== "true") return false;
  if (process.env.NODE_ENV === "production") return false;
  return true;
}
