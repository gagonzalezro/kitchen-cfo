import { redirect } from "next/navigation";
import { AuthCallbackHandler } from "@/components/auth/auth-callback-handler";

export const dynamic = "force-dynamic";

type HomePageProps = {
  searchParams: Promise<{
    neon_auth_session_verifier?: string | string[];
  }>;
};

export default async function Home({ searchParams }: HomePageProps) {
  const { neon_auth_session_verifier: rawVerifier } = await searchParams;
  const verifier = Array.isArray(rawVerifier) ? rawVerifier[0] : rawVerifier;

  if (verifier) {
    return <AuthCallbackHandler />;
  }

  // Redirect to admin — middleware handles auth check and bounces
  // unauthenticated users to /auth/sign-in
  redirect("/admin/ingredients");
}
