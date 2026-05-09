import { createRouteLogger } from "@/lib/logger";
import { z, toJSONSchema, type ZodType } from "zod";

export interface LocalModelImageInput {
  base64Data: string;
  mediaType: string;
}

interface LocalModelRequestBase {
  label: string;
  prompt: string;
  system?: string;
  model?: string;
  baseUrl?: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  images?: LocalModelImageInput[];
}

interface LocalModelTextRequest extends LocalModelRequestBase {
  format?: Record<string, unknown> | "json";
}

interface OllamaChatResponse {
  error?: string;
  message?: {
    content?: string;
  };
}

export interface LocalModelAvailability {
  available: boolean;
  model: string;
  baseUrl: string;
  checkedAt: string;
  error: string | null;
}

const DEFAULT_OLLAMA_BASE_URL = "http://127.0.0.1:11434";
const DEFAULT_OLLAMA_MODEL = "gemma4:latest";
const DEFAULT_TIMEOUT_MS = 120_000;
const LOCAL_MODEL_STATUS_TIMEOUT_MS = 1_500;
const LOCAL_MODEL_STATUS_TTL_MS = 30_000;

let cachedAvailability:
  | { expiresAt: number; value: LocalModelAvailability }
  | null = null;

function getOllamaBaseUrl(): string {
  return (process.env.OLLAMA_BASE_URL ?? DEFAULT_OLLAMA_BASE_URL).replace(/\/+$/, "");
}

function getOllamaDefaultModel(): string {
  return process.env.OLLAMA_MODEL?.trim() || DEFAULT_OLLAMA_MODEL;
}

export function getOllamaVisionModel(): string | null {
  const model = process.env.OLLAMA_VISION_MODEL?.trim();
  return model ? model : null;
}

function shouldLogOllamaDebug(): boolean {
  const value = process.env.OLLAMA_DEBUG_LOGS?.trim().toLowerCase();
  return value === "1" || value === "true" || value === "yes" || value === "on";
}

function getOllamaTimeoutMs(override?: number): number {
  if (override && Number.isFinite(override) && override > 0) return override;
  const raw = Number(process.env.OLLAMA_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_TIMEOUT_MS;
}

function resolveModel(request: LocalModelRequestBase): string {
  if (request.model?.trim()) return request.model.trim();
  if (request.images && request.images.length > 0) {
    return getOllamaVisionModel() ?? getOllamaDefaultModel();
  }
  return getOllamaDefaultModel();
}

export async function getLocalModelAvailability(
  options?: { force?: boolean; timeoutMs?: number },
): Promise<LocalModelAvailability> {
  if (
    !options?.force &&
    cachedAvailability &&
    cachedAvailability.expiresAt > Date.now()
  ) {
    return cachedAvailability.value;
  }

  const model = getOllamaDefaultModel();
  const baseUrl = getOllamaBaseUrl();
  const timeoutMs =
    options?.timeoutMs && Number.isFinite(options.timeoutMs)
      ? options.timeoutMs
      : LOCAL_MODEL_STATUS_TIMEOUT_MS;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${baseUrl}/api/tags`, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    const value: LocalModelAvailability = {
      available: response.ok,
      model,
      baseUrl,
      checkedAt: new Date().toISOString(),
      error: response.ok
        ? null
        : `Local AI responded with status ${response.status}.`,
    };

    cachedAvailability = {
      value,
      expiresAt: Date.now() + LOCAL_MODEL_STATUS_TTL_MS,
    };

    return value;
  } catch (error) {
    const value: LocalModelAvailability = {
      available: false,
      model,
      baseUrl,
      checkedAt: new Date().toISOString(),
      error:
        error instanceof Error && error.name === "AbortError"
          ? `Local AI did not respond within ${timeoutMs}ms.`
          : "Local AI is unavailable in this environment.",
    };

    cachedAvailability = {
      value,
      expiresAt: Date.now() + LOCAL_MODEL_STATUS_TTL_MS,
    };

    return value;
  } finally {
    clearTimeout(timeout);
  }
}

function buildMessages(request: LocalModelRequestBase) {
  const messages: Array<Record<string, unknown>> = [];

  if (request.system?.trim()) {
    messages.push({ role: "system", content: request.system });
  }

  messages.push({
    role: "user",
    content: request.prompt,
    ...(request.images && request.images.length > 0
      ? { images: request.images.map((image) => image.base64Data) }
      : {}),
  });

  return messages;
}

export function cleanLocalModelText(content: string): string {
  return content
    .replace(/<\|channel\|>thought[\s\S]*?(?:<channel\|>|<\|end\|>)/g, "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<\|[^>]+\|>/g, "")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function requestLocalModel(request: LocalModelTextRequest): Promise<string> {
  const log = createRouteLogger(`llm/local/${request.label}`);
  const timeoutMs = getOllamaTimeoutMs(request.timeoutMs);
  const model = resolveModel(request);
  const baseUrl = request.baseUrl?.trim().replace(/\/+$/, "") || getOllamaBaseUrl();
  const debug = shouldLogOllamaDebug();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  if (debug) {
    log.info("ollama prompt send", {
      model,
      baseUrl,
      timeoutMs,
      promptSystem: request.system ?? "",
      promptUser: request.prompt,
      imageCount: request.images?.length ?? 0,
      imageTypes: request.images?.map((image) => image.mediaType) ?? [],
      format: request.format ?? "text",
    });
  }

  try {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        think: false,
        keep_alive: "15m",
        format: request.format,
        messages: buildMessages(request),
        options: {
          temperature: request.temperature ?? 0.2,
          top_p: 0.95,
          top_k: 64,
          num_predict: request.maxTokens ?? 220,
        },
      }),
    });

    const data = (await response.json()) as OllamaChatResponse;

    if (!response.ok) {
      throw new Error(data.error || `Ollama request failed with status ${response.status}`);
    }

    const cleaned = cleanLocalModelText(data.message?.content?.trim() ?? "");
    if (!cleaned) {
      throw new Error("Ollama returned no text");
    }

    if (debug) {
      log.info("ollama response received", {
        model,
        rawResponse: data.message?.content?.trim() ?? "",
        cleanedResponse: cleaned,
      });
    }

    return cleaned;
  } catch (error) {
    if (debug) {
      log.error("ollama request failed", error, {
        model,
        baseUrl,
        timeoutMs,
      });
    }

    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`Ollama timed out after ${timeoutMs}ms using model ${model}`);
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function generateLocalModelText(
  request: LocalModelRequestBase,
): Promise<string> {
  return requestLocalModel(request);
}

function safeParseJson(raw: string): unknown {
  return JSON.parse(cleanLocalModelText(raw));
}

export async function generateLocalModelObject<T>(
  request: LocalModelRequestBase & {
    schema: ZodType<T>;
  },
): Promise<T> {
  const raw = await requestLocalModel({
    ...request,
    format: toJSONSchema(request.schema as z.ZodType),
  });

  let parsed: unknown;
  try {
    parsed = safeParseJson(raw);
  } catch {
    throw new Error("Ollama returned invalid JSON");
  }

  return request.schema.parse(parsed);
}
