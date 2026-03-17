import * as React from "react"

import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-10 w-full min-w-0 rounded-[1rem] border border-input bg-background/72 px-[var(--control-inline-padding)] py-[5px] text-sm shadow-[inset_0_1px_0_oklch(1_0_0_/_0.35)] transition-[color,box-shadow,background-color,border-color,transform] duration-200 outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground/90 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/45",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  )
}

export { Input }
