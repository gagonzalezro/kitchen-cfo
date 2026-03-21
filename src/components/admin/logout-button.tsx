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
      variant="ghost"
      size="sm"
      className="h-8 gap-1.5 rounded-md border-none bg-transparent px-2.5 text-[0.8125rem] text-white/60 shadow-none hover:bg-white/8 hover:text-white/90"
      onClick={handleSignOut}
    >
      <LogOut data-icon="inline-start" />
      Sign out
    </Button>
  );
}
