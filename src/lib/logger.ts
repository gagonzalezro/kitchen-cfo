// src/lib/logger.ts
// Structured JSON logging for API routes.
// Outputs to console (picked up by Vercel Runtime Logs).
// Usage: const log = createRouteLogger("/api/example", req);
//        log.info("start"); ... log.done(); ... log.error("failed", err);

type LogLevel = "info" | "warn" | "error";

interface RouteLogger {
  info: (msg: string, extra?: Record<string, unknown>) => void;
  warn: (msg: string, extra?: Record<string, unknown>) => void;
  error: (msg: string, err?: unknown, extra?: Record<string, unknown>) => void;
  done: (extra?: Record<string, unknown>) => void;
}

function emit(level: LogLevel, route: string, requestId: string | null, start: number, msg: string, extra?: Record<string, unknown>) {
  const payload: Record<string, unknown> = {
    level,
    route,
    msg,
    ms: Date.now() - start,
    ...(requestId ? { requestId } : {}),
    ...extra,
  };
  if (level === "error") {
    console.error(JSON.stringify(payload));
  } else if (level === "warn") {
    console.warn(JSON.stringify(payload));
  } else {
    console.log(JSON.stringify(payload));
  }
}

function resolveRequestId(input?: Request | string | null): string | null {
  if (!input) return null;
  if (typeof input === "string") return input;
  return input.headers.get("x-request-id") ?? input.headers.get("x-vercel-id");
}

export function createRouteLogger(route: string, reqOrRequestId?: Request | string | null): RouteLogger {
  const start = Date.now();
  const requestId = resolveRequestId(reqOrRequestId);

  return {
    info: (msg, extra) => emit("info", route, requestId, start, msg, extra),
    warn: (msg, extra) => emit("warn", route, requestId, start, msg, extra),
    error: (msg, err, extra) => emit("error", route, requestId, start, msg, {
      error: err instanceof Error ? err.message : String(err ?? ""),
      ...extra,
    }),
    done: (extra) => emit("info", route, requestId, start, "done", extra),
  };
}
