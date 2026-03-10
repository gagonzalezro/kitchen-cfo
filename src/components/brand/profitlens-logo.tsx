import { cn } from "@/lib/utils";

type ProfitLensLogoProps = {
  variant?: "full" | "mark";
  /** "light" for light backgrounds (default), "dark" for dark/green backgrounds */
  theme?: "light" | "dark";
  className?: string;
};

export function ProfitLensLogo({
  variant = "full",
  theme = "light",
  className,
}: ProfitLensLogoProps) {
  if (variant === "mark") {
    return (
      <svg
        viewBox="0 0 256 256"
        aria-label="ProfitLens"
        className={cn("size-10 shrink-0", className)}
      >
        <circle cx="128" cy="128" r="110" fill="#1F7A63" />
        <circle cx="128" cy="128" r="70" fill="none" stroke="#FFFFFF" strokeWidth="10" opacity="0.9" />
        <polyline
          points="80,150 110,120 140,135 175,95"
          fill="none"
          stroke="#F59E0B"
          strokeWidth="10"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polygon points="175,95 190,102 178,115" fill="#F59E0B" />
      </svg>
    );
  }

  const dark = theme === "dark";
  const ring = dark ? "#FFFFFF" : "#1F7A63";
  const ringFaded = dark ? "rgba(255,255,255,0.4)" : "rgba(31,122,99,0.4)";
  const textPrimary = dark ? "#FFFFFF" : "#1F2937";
  const textSecondary = dark ? "rgba(255,255,255,0.82)" : "#1F7A63";

  return (
    <svg
      viewBox="0 0 600 200"
      aria-label="ProfitLens"
      className={cn("h-9 w-auto shrink-0", className)}
    >
      <circle cx="90" cy="100" r="60" fill="none" stroke={ring} strokeWidth="10" />
      <circle cx="90" cy="100" r="40" fill="none" stroke={ringFaded} strokeWidth="4" />
      <polyline
        points="60,115 80,95 100,105 120,75"
        fill="none"
        stroke="#F59E0B"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <polygon points="120,75 130,80 122,88" fill="#F59E0B" />
      <text
        x="170"
        y="115"
        fontFamily="var(--font-manrope), Manrope, Inter, sans-serif"
        fontSize="60"
        fill={textPrimary}
        fontWeight="600"
      >
        Profit<tspan fill={textSecondary}>Lens</tspan>
      </text>
    </svg>
  );
}
