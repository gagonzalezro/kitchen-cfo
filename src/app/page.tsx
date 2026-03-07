import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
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

  const { data: session } = await auth.getSession();
  if (session?.user?.id) {
    redirect("/admin/ingredients");
  }
  redirect("/auth/sign-in");
}
