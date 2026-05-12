// middleware.ts
// Kitchen CFO AI-v2 — Auth Guard + Security Headers
// Protects admin, reports, and chef routes.
// Applies security headers to all matched responses.
// Applies no-cache to all /api/* responses.

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { applySecurityHeaders, noCache } from "@/lib/security-headers";
import { getOrCreateRequestId, REQUEST_ID_HEADER } from "@/lib/request-id";

const authMiddleware = auth.middleware({ loginUrl: "/auth/sign-in" });

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  const requestId = getOrCreateRequestId(request.headers);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(REQUEST_ID_HEADER, requestId);
  const isMobileInvoiceRoute = pathname === "/admin/purchases/scan/mobile";

  if (isMobileInvoiceRoute) {
    console.log(JSON.stringify({
      level: "info",
      route: "middleware/mobile-scan",
      msg: "request-start",
      requestId,
      method: request.method,
      pathname,
      host: request.headers.get("host"),
      forwardedHost: request.headers.get("x-forwarded-host"),
      forwardedProto: request.headers.get("x-forwarded-proto"),
      forwardedFor: request.headers.get("x-forwarded-for"),
      realIp: request.headers.get("x-real-ip"),
      userAgent: request.headers.get("user-agent"),
      referer: request.headers.get("referer"),
    }));
  }

  // Run auth guard on protected page routes
  const isProtectedPage =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/reports") ||
    pathname.startsWith("/chef");

  let response: NextResponse;

  if (isProtectedPage) {
    // auth.middleware returns NextResponse (redirect or next)
    response = (await authMiddleware(request)) as NextResponse;
  } else {
    response = pathname.startsWith("/api/")
      ? NextResponse.next({ request: { headers: requestHeaders } })
      : NextResponse.next();
  }

  // Apply security headers to all matched routes
  applySecurityHeaders(response);
  response.headers.set(REQUEST_ID_HEADER, requestId);

  // No-cache for all API routes (sensitive data, always fresh)
  if (pathname.startsWith("/api/")) {
    noCache(response);
  }

  if (isMobileInvoiceRoute) {
    console.log(JSON.stringify({
      level: "info",
      route: "middleware/mobile-scan",
      msg: "response-ready",
      requestId,
      method: request.method,
      pathname,
      status: response.status,
      location: response.headers.get("location"),
    }));
  }

  return response;
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/reports/:path*",
    "/chef/:path*",
    "/api/:path*",
    "/auth/:path*",
  ],
};
