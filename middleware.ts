// middleware.ts
// Kitchen CFO AI-v2 — Auth Guard
// Protect admin routes only.
// OAuth callbacks return to "/" with ?neon_auth_session_verifier=...
// and are handled there before navigating into /admin.

import { auth } from "@/lib/auth";

export default auth.middleware({
  loginUrl: "/auth/sign-in",
});

export const config = {
  matcher: ["/admin/:path*", "/reports/:path*", "/chef/:path*"],
};
