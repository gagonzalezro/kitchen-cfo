// src/app/(public)/auth/[path]/page.tsx
// Kitchen CFO AI-v2 — Neon Auth UI pages
// Handles: sign-in, sign-up, forgot-password, reset-password, callback, sign-out
// Google OAuth shown automatically when configured in Neon Console → Auth → OAuth providers

import { AuthView } from "@neondatabase/auth/react";

export const dynamicParams = false;

export async function generateStaticParams() {
  return [
    { path: "sign-in" },
    { path: "sign-up" },
    { path: "forgot-password" },
    { path: "reset-password" },
    { path: "callback" },
    { path: "sign-out" },
  ];
}

export default async function AuthPage({
  params,
}: {
  params: Promise<{ path: string }>;
}) {
  const { path } = await params;
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <AuthView path={path} />
    </div>
  );
}
