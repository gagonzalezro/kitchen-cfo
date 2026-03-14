// src/services/email/templates/helpers.ts
// Shared utilities for ProfitLens email templates.
// Keep all formatting and layout primitives here to avoid duplication.

export function formatAud(v: number) {
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
    maximumFractionDigits: 0,
  }).format(Math.abs(v));
}

export function formatPct(v: number) {
  return `${v.toFixed(1)}%`;
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-AU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/** App URL for CTA links. Falls back to profitlens.app. */
export function appUrl() {
  return process.env.NEXT_PUBLIC_APP_URL ?? "https://app.profitlens.app";
}

/** Shared email footer with CTA and branding. */
export function emailFooter(
  reportId: string,
  generatedAt: string,
  basePath: string = "reports",
  ctaLabel?: string,
) {
  const resolvedLabel = ctaLabel ?? "View Full Report \u2192";
  const url = `${appUrl()}/${basePath}/${reportId}`;
  return `
<!-- CTA -->
<tr><td style="padding:0 32px 20px">
  <table width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr><td align="center">
      <a href="${url}" style="display:inline-block;padding:12px 32px;background:#22c55e;color:#020617;font-size:14px;font-weight:700;text-decoration:none;border-radius:8px;letter-spacing:-0.3px" target="_blank">
        ${resolvedLabel}
      </a>
    </td></tr>
  </table>
</td></tr>

<!-- FOOTER -->
<tr><td style="padding:16px 32px;background:#f8fbfa;border-top:1px solid #dfe7e4">
  <table width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td style="font-size:11px;color:#9aada8">ProfitLens &middot; ${formatDate(generatedAt)}</td>
      <td style="text-align:right;font-size:11px;color:#9aada8">All figures in AUD</td>
    </tr>
    <tr>
      <td colspan="2" style="padding-top:8px;font-size:10px;color:#c4d1cc">
        Delivered by <a href="https://profitlens.app" style="color:#1f7a63;text-decoration:none" target="_blank">profitlens.app</a> &middot; Pilot access
      </td>
    </tr>
  </table>
</td></tr>`;
}
