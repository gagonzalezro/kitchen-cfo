# Authentication & Tenant Isolation

Kitchen CFO uses Neon Auth (managed Better Auth) for authentication. All API routes are tenant-scoped — every authenticated user belongs to a restaurant, and all data access is restricted to that restaurant.

## Capabilities

### Server-Side Authentication

Used in Next.js API route handlers and server components.

```typescript { .api }
import { auth } from "@/lib/auth";
import type { Session } from "@/lib/auth";

// Auth instance — used for session management
const auth: ReturnType<typeof createNeonAuth>;

// Get current session
const { data: session } = await auth.getSession();
// session?.user?.id — authenticated user ID

// Get session bypassing cache (for stale/missing sessions)
const { data: session } = await auth.getSession({
  query: { disableCookieCache: "true" }
});

// Use as middleware (Next.js middleware.ts)
export default auth.middleware({ loginUrl: "/auth/sign-in" });
export const config = { matcher: ["/admin/:path*"] };

type Session = Awaited<ReturnType<typeof auth.getSession>>["data"];
```

**Requires:** `NEON_AUTH_BASE_URL` and `NEON_AUTH_COOKIE_SECRET` environment variables.

### Client-Side Authentication

Used in browser components (must have `"use client"` directive).

```typescript { .api }
import { authClient, signIn, signOut, useSession } from "@/lib/auth-client";

// Sign in (triggers OAuth flow)
await signIn();

// Sign out
await signOut();

// React hook for session state
function MyComponent() {
  const { data: session, isPending } = useSession();
  // session?.user — authenticated user, null if not logged in
  // isPending — true while session is loading
}
```

### Tenant Isolation

All API routes must call `requireTenantRestaurantId()` to enforce tenant isolation.

```typescript { .api }
import { requireTenantRestaurantId, handleTenantError, TenantError } from "@/lib/tenant";

/**
 * Resolves the authenticated user's restaurantId.
 * Must be called in every tenant-scoped API route.
 *
 * @returns { restaurantId: string, userId: string }
 * @throws TenantError(401) if user is not authenticated
 * @throws TenantError(403) if user has no restaurant association
 */
function requireTenantRestaurantId(): Promise<{
  restaurantId: string;
  userId: string;
}>;

/**
 * Converts TenantError to NextResponse with appropriate HTTP status.
 * Re-throws non-TenantErrors.
 *
 * @param error - Caught error from try/catch block
 * @returns NextResponse JSON with { error: string } and status 401 or 403
 * @throws Re-throws if error is not a TenantError
 */
function handleTenantError(error: unknown): NextResponse;

class TenantError extends Error {
  constructor(message: string, status?: number);
  readonly name: "TenantError";
  readonly status: number;  // default 403
}
```

## Usage Pattern in API Routes

Every API route handler follows this pattern:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";

export async function GET(request: NextRequest) {
  try {
    // Step 1: Resolve tenant
    const { restaurantId } = await requireTenantRestaurantId();

    // Step 2: Query scoped to restaurantId
    const data = await prisma.ingredient.findMany({
      where: { restaurantId },
    });

    return NextResponse.json(data);
  } catch (error) {
    // Handles TenantError (401/403), re-throws others
    return handleTenantError(error);
  }
}
```

## Auth Middleware

The `middleware.ts` at the project root protects all `/admin/**` routes:

```typescript
// middleware.ts
import { auth } from "@/lib/auth";

export default auth.middleware({ loginUrl: "/auth/sign-in" });
export const config = { matcher: ["/admin/:path*"] };
```

Unauthenticated requests to `/admin/**` are redirected to `/auth/sign-in`.

## User-Restaurant Association

The `UserRestaurant` model links users to restaurants with a role:

| Role | Description |
|---|---|
| `FOUNDER_ADMIN` | Full access, can manage all settings |
| `OWNER` | Can view reports and manage ingredients/recipes |
| `CHEF` | Can view reports |

V1 implementation: each user has exactly one restaurant association.

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `NEON_AUTH_BASE_URL` | Yes | Neon Auth configuration URL from Neon Console → Auth → Configuration |
| `NEON_AUTH_COOKIE_SECRET` | Yes | Secret for cookie signing |
