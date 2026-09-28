import { describe, expect, it, vi } from "vitest";
import {
  createPurchaseInvoiceScanImages,
  resolvePurchaseScanFileKind,
} from "@/services/llm/purchase-invoice-scan";

function buildTestPdf(text: string) {
  const safeText = text.replace(/[()\\]/g, "");
  const stream = `BT
/F1 24 Tf
72 96 Td
(${safeText}) Tj
ET`;

  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    `5 0 obj\n<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}\nendstream\nendobj\n`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += object;
  }

  const xrefStart = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (const offset of offsets) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}

describe("resolvePurchaseScanFileKind", () => {
  it("recognizes supported image mime types", () => {
    expect(resolvePurchaseScanFileKind("invoice.jpg", "image/jpeg")).toBe("image");
    expect(resolvePurchaseScanFileKind("invoice.png", "image/png")).toBe("image");
  });

  it("recognizes PDFs by mime type", () => {
    expect(resolvePurchaseScanFileKind("invoice.pdf", "application/pdf")).toBe("pdf");
  });

  it("falls back to file extension when mime type is missing", () => {
    expect(resolvePurchaseScanFileKind("invoice.PDF", "")).toBe("pdf");
    expect(resolvePurchaseScanFileKind("invoice.jpeg", "")).toBe("image");
  });

  it("rejects unsupported files", () => {
    expect(resolvePurchaseScanFileKind("invoice.csv", "text/csv")).toBeNull();
  });
});

describe("createPurchaseInvoiceScanImages", () => {
  it("renders the first PDF page into a PNG image", async () => {
    const images = await createPurchaseInvoiceScanImages({
      fileName: "invoice.pdf",
      fileType: "application/pdf",
      buffer: buildTestPdf("Invoice regression"),
    });

    expect(images).toHaveLength(1);
    expect(images[0]?.mediaType).toBe("image/png");
    expect(images[0]?.base64Data.length).toBeGreaterThan(1000);
  });

  it("P04: rejects a PDF longer than the scan cap instead of silently truncating", async () => {
    // Mocked PDFParse (unit-level): exercises the page-count guard without
    // hand-building a real multi-page PDF. Real-provider OCR stays NOT_RUN.
    const { PDFParse } = await import("pdf-parse");
    const getInfo = vi
      .spyOn(PDFParse.prototype, "getInfo")
      .mockResolvedValueOnce({ total: 4 } as never);
    const getScreenshot = vi.spyOn(PDFParse.prototype, "getScreenshot");
    try {
      await expect(
        createPurchaseInvoiceScanImages({
          fileName: "long-invoice.pdf",
          fileType: "application/pdf",
          buffer: buildTestPdf("page one"),
        }),
      ).rejects.toThrow(/4 pages.*at most 3/s);
      expect(getScreenshot).not.toHaveBeenCalled();
    } finally {
      getInfo.mockRestore();
      getScreenshot.mockRestore();
    }
  });
});
