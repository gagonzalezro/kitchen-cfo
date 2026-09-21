// src/services/notifications/whatsapp.ts
// Kitchen CFO AI-v2 — WhatsApp push via Twilio (Chef Control Loop)
//
// Sends the weekly chef checklist + N+1 verification results to the chef's
// phone. Resend email stays as the owner channel; WhatsApp is the chef push
// channel. All sends are caller-guarded non-fatal: when Twilio env or the
// chef phone is missing, pushChefBriefing resolves { sent: false } with a
// reason instead of throwing — the pipeline must never fail on push.

import { createRouteLogger } from "@/lib/logger";

const log = createRouteLogger("notifications/whatsapp");

interface WhatsAppConfig {
  accountSid: string;
  authToken: string;
  fromNumber: string; // Twilio WhatsApp sender, e.g. "+14155238886"
}

function getWhatsAppConfig(): WhatsAppConfig | null {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const fromNumber = process.env.TWILIO_WHATSAPP_FROM?.trim();
  if (!accountSid || !authToken || !fromNumber) return null;
  return { accountSid, authToken, fromNumber };
}

export function isWhatsAppConfigured(): boolean {
  return getWhatsAppConfig() !== null;
}

/** Normalizes to E.164-ish digits. Returns null when unusable. */
export function normalizePhone(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[\s()-]/g, "");
  if (!/^\+\d{7,15}$/.test(cleaned)) return null;
  return cleaned;
}

export interface WhatsAppSendResult {
  sent: boolean;
  messageSid?: string;
  reason?: string;
}

export async function sendWhatsAppText(
  to: string,
  body: string,
): Promise<WhatsAppSendResult> {
  const config = getWhatsAppConfig();
  if (!config) return { sent: false, reason: "whatsapp-not-configured" };

  const toPhone = normalizePhone(to);
  if (!toPhone) return { sent: false, reason: "invalid-recipient-phone" };

  const url =
    `https://api.twilio.com/2010-04-01/Accounts/${config.accountSid}/Messages.json`;
  const credentials = Buffer.from(
    `${config.accountSid}:${config.authToken}`,
  ).toString("base64");

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      To: `whatsapp:${toPhone}`,
      From: `whatsapp:${config.fromNumber}`,
      Body: body.slice(0, 1500),
    }).toString(),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    log.warn("twilio-send-failed", { status: res.status, detail: detail.slice(0, 200) });
    return { sent: false, reason: `twilio-${res.status}` };
  }

  const data = (await res.json().catch(() => ({}))) as { sid?: string };
  log.info("whatsapp-sent", { sid: data.sid ?? null });
  return { sent: true, messageSid: data.sid };
}

export interface ChefBriefingAction {
  title: string;
  owner: string;
  dueDate: string | null;
}

export interface ChefBriefingVerification {
  note: string;
}

/**
 * Pushes the weekly kitchen checklist to the chef over WhatsApp:
 * open actions with owner/due + last week's verified outcomes
 * ("Down $120" vs "Still $260").
 */
export async function pushChefBriefing(params: {
  toPhone?: string | null;
  restaurantName: string;
  weekLabel: string;
  openActions: ChefBriefingAction[];
  verifications: ChefBriefingVerification[];
}): Promise<WhatsAppSendResult> {
  const toPhone = normalizePhone(params.toPhone);
  if (!toPhone) return { sent: false, reason: "no-chef-phone" };
  if (!isWhatsAppConfigured()) return { sent: false, reason: "whatsapp-not-configured" };

  const lines: string[] = [
    `ProfitLens kitchen brief — ${params.restaurantName} (${params.weekLabel})`,
  ];

  if (params.openActions.length > 0) {
    lines.push("", "This week:");
    params.openActions.slice(0, 3).forEach((action, i) => {
      const meta = [action.owner.toLowerCase(), action.dueDate ?? "before next report"]
        .filter(Boolean)
        .join(" · ");
      lines.push(`${i + 1}. ${action.title} (${meta})`);
    });
  }

  if (params.verifications.length > 0) {
    lines.push("", "Last week check:");
    for (const verification of params.verifications.slice(0, 2)) {
      lines.push(`- ${verification.note}`);
    }
  }

  if (params.openActions.length === 0 && params.verifications.length === 0) {
    lines.push("", "No urgent kitchen actions — operations on track.");
  }

  return sendWhatsAppText(toPhone, lines.join("\n"));
}
