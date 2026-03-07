import { redirect } from "next/navigation";

// Legacy route — now handled by /auth/[path] with Neon Auth UI
export default function SignInRedirect() {
  redirect("/auth/sign-in");
}
