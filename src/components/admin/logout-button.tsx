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
      className="h-10 rounded-2xl justify-start border-white/14 bg-black/10 px-3.5 text-white shadow-none transition-[background-color,border-color,color,transform] duration-200 hover:-translate-y-px hover:border-white/22 hover:bg-white/10 hover:text-white"
      onClick={handleSignOut}
    >
      <LogOut data-icon="inline-start" />
      Sign out
    </Button>
  );
}
