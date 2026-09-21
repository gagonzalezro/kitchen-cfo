// src/lib/inbound-address.ts
// Utilities for dedicated venue inbound invoice email addresses.

const DEFAULT_INBOUND_DOMAIN = process.env.INBOUND_EMAIL_DOMAIN || "inbound.profitlens.app";

/**
 * Returns the dedicated inbound email address for a restaurant.
 * Example: invoices+cuid12345@inbound.profitlens.app
 */
export function getRestaurantInboundEmail(restaurantId: string): string {
  const domain = (process.env.INBOUND_EMAIL_DOMAIN || DEFAULT_INBOUND_DOMAIN).trim().toLowerCase();
  return `invoices+${restaurantId}@${domain}`;
}

/**
 * Extracts a restaurant identifier or slug from an inbound recipient address.
 * Supports:
 * - invoices+restaurantId@domain
 * - invoices-restaurantId@domain
 * - restaurantId@inbound.domain
 */
export function extractRestaurantIdFromInboundEmail(recipient: string): string | null {
  if (!recipient || typeof recipient !== "string") return null;

  const clean = recipient.trim().toLowerCase();

  // Match: invoices+<id>@ or invoices-<id>@
  const plusMatch = clean.match(/^<?invoices[+-]([a-z0-9_-]+)@/i);
  if (plusMatch?.[1]) {
    return plusMatch[1];
  }

  // Match: <id>@inbound.<domain>
  const domainMatch = clean.match(/^<?([a-z0-9_-]+)@inbound\./i);
  if (domainMatch?.[1] && domainMatch[1] !== "invoices") {
    return domainMatch[1];
  }

  return null;
}
