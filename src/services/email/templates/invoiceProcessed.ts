// src/services/email/templates/invoiceProcessed.ts
// Email notification sent to restaurant owner/manager when an inbound invoice has been processed.

import { appUrl, formatDate } from "./helpers";

export interface InvoiceProcessedEmailProps {
  restaurantName: string;
  supplierName: string;
  invoiceDate: string;
  invoiceRef: string | null;
  batchId: string;
  totalCostAud: number;
  matchedCount: number;
  unmatchedCount: number;
  unmatchedItems?: Array<{ name: string; reason: string }>;
}

export function invoiceProcessedHtml(props: InvoiceProcessedEmailProps): string {
  const {
    restaurantName,
    supplierName,
    invoiceDate,
    invoiceRef,
    batchId,
    totalCostAud,
    matchedCount,
    unmatchedCount,
    unmatchedItems = [],
  } = props;

  const formattedTotal = new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
  }).format(totalCostAud);

  const reviewUrl = `${appUrl()}/admin/purchases/${batchId}`;
  const purchasesUrl = `${appUrl()}/admin/purchases`;

  const unmatchedRowsHtml = unmatchedItems
    .slice(0, 5)
    .map(
      (item) => `
      <tr>
        <td style="padding:6px 0;font-size:13px;color:#1e293b;font-weight:500;">${item.name}</td>
        <td style="padding:6px 0;font-size:12px;color:#64748b;text-align:right;">${item.reason}</td>
      </tr>
    `,
    )
    .join("");

  const extraUnmatchedNote =
    unmatchedItems.length > 5
      ? `<p style="margin:6px 0 0;font-size:12px;color:#64748b;">+ ${unmatchedItems.length - 5} more unmatched item(s)</p>`
      : "";

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Invoice Processed - ProfitLens</title>
</head>
<body style="margin:0;padding:24px 0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f5f9;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 1px 3px rgba(0,0,0,0.05);">
          <!-- HEADER -->
          <tr>
            <td style="padding:28px 32px 20px;background-color:#0f172a;color:#ffffff;">
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td>
                    <span style="font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#94a3b8;font-weight:700;">PROFITLENS INTAKE</span>
                    <h1 style="margin:4px 0 0;font-size:20px;font-weight:700;color:#ffffff;">Invoice Drafted: ${supplierName}</h1>
                  </td>
                  <td style="text-align:right;vertical-align:bottom;">
                    <span style="font-size:12px;color:#cbd5e1;">${restaurantName}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- SUMMARY STRIP -->
          <tr>
            <td style="padding:24px 32px;background-color:#f8fafc;border-bottom:1px solid #e2e8f0;">
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="33%" style="vertical-align:top;">
                    <span style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:600;letter-spacing:0.5px;">Total Amount</span>
                    <div style="font-size:22px;font-weight:800;color:#0f172a;margin-top:2px;">${formattedTotal}</div>
                  </td>
                  <td width="33%" style="vertical-align:top;">
                    <span style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:600;letter-spacing:0.5px;">Invoice Details</span>
                    <div style="font-size:13px;font-weight:600;color:#334155;margin-top:4px;">
                      ${invoiceRef ? `#${invoiceRef}` : "No Ref"} &middot; ${invoiceDate ? formatDate(invoiceDate) : "Recent"}
                    </div>
                  </td>
                  <td width="33%" style="vertical-align:top;text-align:right;">
                    <span style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:600;letter-spacing:0.5px;">Matching</span>
                    <div style="font-size:14px;font-weight:700;color:#16a34a;margin-top:4px;">
                      ${matchedCount} item${matchedCount === 1 ? "" : "s"} matched
                    </div>
                    ${
                      unmatchedCount > 0
                        ? `<div style="font-size:12px;font-weight:600;color:#d97706;margin-top:2px;">${unmatchedCount} item${unmatchedCount === 1 ? "" : "s"} need review</div>`
                        : ""
                    }
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- BODY / UNMATCHED ITEMS -->
          <tr>
            <td style="padding:28px 32px 20px;">
              ${
                unmatchedCount > 0
                  ? `
                <div style="padding:16px;background-color:#fffbeb;border:1px solid #fef3c7;border-radius:8px;margin-bottom:20px;">
                  <h3 style="margin:0 0 8px;font-size:14px;font-weight:700;color:#92400e;">
                    Action Required: Confirm ${unmatchedCount} Unmatched Item${unmatchedCount === 1 ? "" : "s"}
                  </h3>
                  <p style="margin:0 0 12px;font-size:13px;color:#78350f;line-height:1.4;">
                    Some items from ${supplierName} did not match an existing ingredient in your pantry. Review and match them in ProfitLens with one click.
                  </p>
                  <table width="100%" cellpadding="0" cellspacing="0" border="0">
                    ${unmatchedRowsHtml}
                  </table>
                  ${extraUnmatchedNote}
                </div>
              `
                  : `
                <div style="padding:16px;background-color:#f0fdf4;border:1px solid #dcfce7;border-radius:8px;margin-bottom:20px;">
                  <h3 style="margin:0 0 4px;font-size:14px;font-weight:700;color:#166534;">100% Matched</h3>
                  <p style="margin:0;font-size:13px;color:#15803d;line-height:1.4;">
                    All line items were automatically matched to your ingredients. Ingredient AP prices have been updated.
                  </p>
                </div>
              `
              }

              <!-- CTA BUTTON -->
              <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;">
                <tr>
                  <td align="center">
                    <a href="${reviewUrl}" style="display:inline-block;padding:12px 32px;background-color:#0f172a;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;border-radius:6px;box-shadow:0 1px 2px rgba(0,0,0,0.1);" target="_blank">
                      ${unmatchedCount > 0 ? "Review Unmatched Items &rarr;" : "View Purchase Batch &rarr;"}
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- FOOTER -->
          <tr>
            <td style="padding:16px 32px;background-color:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#94a3b8;">
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td>ProfitLens &middot; Zero-Portal Inbound Intake</td>
                  <td style="text-align:right;">
                    <a href="${purchasesUrl}" style="color:#64748b;text-decoration:none;">Purchases Hub</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();
}
