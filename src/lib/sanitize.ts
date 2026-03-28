// src/lib/sanitize.ts
// Shared security utilities for input/output sanitization.

/** Escape HTML special characters to prevent XSS in server-rendered HTML. */
export function escapeHtml(s: string | number | null | undefined): string {
  const str = String(s ?? "");
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Maximum upload file size: 10 MB (matches /api/purchases/scan limit). */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
