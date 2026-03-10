"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface NavLinkProps {
  href: string;
  label: string;
  icon: LucideIcon;
}

export function NavLink({ href, label, icon: Icon }: NavLinkProps) {
  const pathname = usePathname();
  const active = pathname === href;

  return (
    <Link
      href={href}
      className={cn(
        "group flex min-w-fit items-center gap-3 rounded-full border px-4 py-3 text-sm font-medium transition-[background-color,color,border-color,transform] focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none lg:rounded-[1.4rem]",
        active
          ? "border-sidebar-primary/30 bg-sidebar-primary text-sidebar-primary-foreground shadow-[0_20px_50px_-34px_rgba(246,214,148,0.95)]"
          : "border-sidebar-border/60 text-sidebar-foreground/78 hover:border-sidebar-border hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
      )}
    >
      <span
        className={cn(
          "flex size-9 items-center justify-center rounded-full border transition-colors",
          active
            ? "border-sidebar-primary-foreground/12 bg-sidebar-primary-foreground/10"
            : "border-sidebar-border/70 bg-sidebar-foreground/5 group-hover:border-sidebar-border"
        )}
      >
        <Icon />
      </span>
      <span className="whitespace-nowrap">{label}</span>
    </Link>
  );
}
