// src/lib/request-id.ts
// Shared request-id helpers for logging and response correlation.

export const REQUEST_ID_HEADER = "x-request-id";

export function getRequestIdFromHeaders(headers: Headers): string | null {
  return (
    headers.get(REQUEST_ID_HEADER) ??
    headers.get("x-vercel-id") ??
    null
  );
}

export function getOrCreateRequestId(headers: Headers): string {
  return getRequestIdFromHeaders(headers) ?? crypto.randomUUID();
}
