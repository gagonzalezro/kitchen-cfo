import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PDFParse } from "pdf-parse";
import Anthropic from "@anthropic-ai/sdk";
import { PurchaseInvoiceJsonSchema } from "@/validators/purchaseInvoiceJson";
import {
  generateLocalModelObject,
  getOllamaVisionModel,
  type LocalModelImageInput,
} from "@/services/llm/local-model";

export type PurchaseScanProvider = "anthropic" | "ollama";
export type PurchaseScanFileKind = "image" | "pdf";

export interface ScanProviderConfig {
  /** "anthropic" | "ollama" | null = auto-detect */
  provider?: string | null;
  ollamaVisionModel?: string | null;
  ollamaBaseUrl?: string | null;
}

const IMAGE_MEDIA_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);
const PDF_MEDIA_TYPE = "application/pdf";
export const MAX_PDF_SCAN_PAGES = 3;
const PDF_SCAN_WIDTH_PX = 1600;
let pdfWorkerConfigured = false;
let pdfWorkerSrc: string | null = null;

const EXTRACTION_PROMPT = `Extract structured purchase invoice data from this image.

Return ONLY valid JSON matching this exact schema:

{
  "Doc": {
    "VendorName": "supplier name",
    "Number": "invoice number or null",
    "Date": "DD/MM/YYYY"
  },
  "Items": [
    {
      "Name": "item name exactly as printed",
      "Quantity": 1.0,
      "ReceiveQuantity": 1.0,
      "Price": 10.00,
      "Total": 10.00,
      "ItemMeasureTypeName": "Kg",
      "ConversionRatioByReceiveType": null,
      "ReceiveTypeSelectedID": null
    }
  ]
}

Rules:
- Do NOT hallucinate items not visible in the image.
- If a value is unclear, use your best reading.
- ItemMeasureTypeName should be: "Kg", "L", "gr", "ml", or "Each"
- Price is per-unit price. Total is line total.
- Date must be DD/MM/YYYY format.
- If invoice number is not visible, set Number to null.
- ConversionRatioByReceiveType and ReceiveTypeSelectedID must be null.`;

function parseJsonText(raw: string) {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  return JSON.parse(cleaned);
}

function ensurePdfWorker() {
  if (pdfWorkerConfigured) return;

  PDFParse.setWorker(resolvePdfWorkerSrc());
  pdfWorkerConfigured = true;
}

function resolvePdfWorkerSrc() {
  if (pdfWorkerSrc) return pdfWorkerSrc;

  const workerPath = path.join(
    process.cwd(),
    "node_modules",
    "pdfjs-dist",
    "legacy",
    "build",
    "pdf.worker.mjs",
  );
  if (!existsSync(workerPath)) {
    throw new Error(`PDF worker file not found at ${workerPath}`);
  }
  pdfWorkerSrc = pathToFileURL(workerPath).href;
  return pdfWorkerSrc;
}

function resolveMediaTypeFromName(fileName: string): string | null {
  const lowerName = fileName.trim().toLowerCase();
  if (lowerName.endsWith(".pdf")) return PDF_MEDIA_TYPE;
  if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) return "image/jpeg";
  if (lowerName.endsWith(".png")) return "image/png";
  if (lowerName.endsWith(".webp")) return "image/webp";
  if (lowerName.endsWith(".gif")) return "image/gif";
  return null;
}

export function resolvePurchaseScanFileKind(
  fileName: string,
  fileType: string,
): PurchaseScanFileKind | null {
  const normalizedType = fileType.trim().toLowerCase();
  if (IMAGE_MEDIA_TYPES.has(normalizedType)) return "image";
  if (normalizedType === PDF_MEDIA_TYPE) return "pdf";

  const fallbackType = resolveMediaTypeFromName(fileName);
  if (fallbackType && IMAGE_MEDIA_TYPES.has(fallbackType)) return "image";
  if (fallbackType === PDF_MEDIA_TYPE) return "pdf";
  return null;
}

function resolvePurchaseScanMediaType(fileName: string, fileType: string): string {
  const normalizedType = fileType.trim().toLowerCase();
  return resolveMediaTypeFromName(fileName) ?? normalizedType;
}

export async function createPurchaseInvoiceScanImages(params: {
  fileName: string;
  fileType: string;
  buffer: Buffer;
}): Promise<LocalModelImageInput[]> {
  const kind = resolvePurchaseScanFileKind(params.fileName, params.fileType);
  if (!kind) {
    throw new Error("Unsupported invoice file type. Use PDF, JPEG, PNG, WebP, or GIF.");
  }

  if (kind === "image") {
    return [
      {
        base64Data: params.buffer.toString("base64"),
        mediaType: resolvePurchaseScanMediaType(params.fileName, params.fileType),
      },
    ];
  }

  ensurePdfWorker();
  const parser = new PDFParse({ data: new Uint8Array(params.buffer) });
  try {
    // P04: never silently drop pages. Invoices longer than the scan cap are
    // rejected for explicit human review instead of ingesting a truncated
    // first-3-pages extract as if it were the whole invoice.
    try {
      const info = await parser.getInfo();
      if (typeof info?.total === "number" && info.total > MAX_PDF_SCAN_PAGES) {
        throw new Error(
          `Invoice has ${info.total} pages; the scanner covers at most ${MAX_PDF_SCAN_PAGES}. Split the invoice or enter it manually so no lines are silently omitted.`,
        );
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes("covers at most")) throw error;
      // getInfo itself failed (e.g. corrupt PDF): fall through to the
      // screenshot attempt so its own error surfaces.
    }
    // Supplier invoices are usually short; cap rendered pages to keep scan latency bounded.
    const screenshots = await parser.getScreenshot({
      first: MAX_PDF_SCAN_PAGES,
      desiredWidth: PDF_SCAN_WIDTH_PX,
      imageDataUrl: false,
      imageBuffer: true,
    });

    if (screenshots.pages.length === 0) {
      throw new Error("PDF has no renderable pages.");
    }

    return screenshots.pages.map((page) => ({
      base64Data: Buffer.from(page.data).toString("base64"),
      mediaType: "image/png",
    }));
  } finally {
    await parser.destroy().catch(() => { });
  }
}

export function resolvePurchaseScanProvider(
  config?: ScanProviderConfig,
): PurchaseScanProvider | null {
  const hasAnthropic = Boolean(process.env.ANTHROPIC_API_KEY?.trim());
  const envVisionModel = getOllamaVisionModel();
  const visionModel = config?.ollamaVisionModel?.trim() || envVisionModel;
  const hasVision = Boolean(visionModel);

  // DB config takes priority over env var preference
  const dbProvider = config?.provider?.trim().toLowerCase();
  if (dbProvider === "ollama") return hasVision ? "ollama" : null;
  if (dbProvider === "anthropic") return hasAnthropic ? "anthropic" : null;

  // Fall back to env var preference then auto-detect
  const envPreferred = process.env.PURCHASE_SCAN_PROVIDER?.trim().toLowerCase();
  if (envPreferred === "ollama" && hasVision) return "ollama";
  if (envPreferred === "anthropic" && hasAnthropic) return "anthropic";
  if (hasVision) return "ollama";
  if (hasAnthropic) return "anthropic";
  return null;
}

async function extractWithAnthropic(params: {
  images: LocalModelImageInput[];
}) {
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! });

  const response = await anthropic.messages.create({
    model: "claude-sonnet-4-5-20250929",
    max_tokens: 2000,
    messages: [
      {
        role: "user",
        content: [
          ...params.images.map((image) => ({
            type: "image" as const,
            source: {
              type: "base64" as const,
              media_type: image.mediaType as "image/jpeg" | "image/png" | "image/webp" | "image/gif",
              data: image.base64Data,
            },
          })),
          {
            type: "text",
            text: EXTRACTION_PROMPT,
          },
        ],
      },
    ],
  });

  const textBlock = response.content.find((block) => block.type === "text");
  if (!textBlock || textBlock.type !== "text") {
    throw new Error("Claude returned no text. Try a clearer image.");
  }

  return {
    extracted: PurchaseInvoiceJsonSchema.parse(parseJsonText(textBlock.text)),
    provider: "anthropic" as const,
    usage: {
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    },
  };
}

async function extractWithOllama(params: {
  images: LocalModelImageInput[];
  config?: ScanProviderConfig;
}) {
  const model =
    params.config?.ollamaVisionModel?.trim() || getOllamaVisionModel() || undefined;
  const baseUrl = params.config?.ollamaBaseUrl?.trim() || undefined;

  // Local vision models process one image at a time reliably.
  // For multi-page PDFs, scan each page independently then merge items.
  const pageResults: Array<ReturnType<typeof PurchaseInvoiceJsonSchema.parse>> = [];
  for (const image of params.images) {
    const result = await generateLocalModelObject({
      label: "purchase-scan",
      system: "Extract purchase invoice data from images. Return valid JSON only.",
      prompt: EXTRACTION_PROMPT,
      schema: PurchaseInvoiceJsonSchema,
      images: [image],
      temperature: 0.1,
      maxTokens: 100000,
      model,
      baseUrl,
    });
    pageResults.push(result);
  }

  // Merge: Doc from first page, Items from all pages combined
  const extracted = PurchaseInvoiceJsonSchema.parse({
    Doc: pageResults[0].Doc,
    Items: pageResults.flatMap((r) => r.Items),
  });

  return {
    extracted,
    provider: "ollama" as const,
    usage: null,
  };
}

export async function extractPurchaseInvoice(params: {
  images: LocalModelImageInput[];
  config?: ScanProviderConfig;
}) {
  const provider = resolvePurchaseScanProvider(params.config);
  if (!provider) {
    throw new Error(
      "No invoice scan provider configured. Go to Settings → AI Scan Provider and select Anthropic or Ollama."
    );
  }

  if (provider === "ollama") {
    return extractWithOllama({ images: params.images, config: params.config });
  }

  return extractWithAnthropic({ images: params.images });
}
