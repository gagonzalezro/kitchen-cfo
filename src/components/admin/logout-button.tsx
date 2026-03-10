"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth-client";

export function LogoutButton() {
  const router = useRouter();

  async function handleSignOut() {
    await signOut();
    router.push("/auth/sign-in");
  }

  return (
    <Button
      variant="outline"
      size="sm"
      className="justify-start border-white/15 bg-white/10 text-white hover:border-white/20 hover:bg-white/16 hover:text-white"
      onClick={handleSignOut}
    >
      <LogOut data-icon="inline-start" />
      Sign out
    </Button>
  );
}
