"use client";

// NeonAuthUIProvider (in layout.tsx) processes the neon_auth_session_verifier
// from the URL and redirects to redirectTo="/admin/ingredients" on success.
// This component just renders a loading state while that exchange happens.
export function AuthCallbackHandler() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <p className="text-sm text-muted-foreground">Completing sign in…</p>
    </div>
  );
}
