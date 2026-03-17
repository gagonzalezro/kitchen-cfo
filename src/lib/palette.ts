export const PALETTE_STORAGE_KEY = "profitlens-palette";

export const APP_PALETTES = [
  {
    id: "current",
    label: "Current",
    description: "Current dark palette with bright green system accents.",
  },
  {
    id: "kitchen",
    label: "Kitchen CFO",
    description: "Kitchen green + profit orange palette for brand-led operations.",
  },
] as const;

export type AppPaletteId = (typeof APP_PALETTES)[number]["id"];

export const DEFAULT_PALETTE: AppPaletteId = "current";

export function isAppPaletteId(value: string | null | undefined): value is AppPaletteId {
  return APP_PALETTES.some((palette) => palette.id === value);
}

export const PALETTE_INIT_SCRIPT = `
(() => {
  const key = "${PALETTE_STORAGE_KEY}";
  const fallback = "${DEFAULT_PALETTE}";
  try {
    const stored = window.localStorage.getItem(key);
    const next = stored === "current" || stored === "kitchen" ? stored : fallback;
    document.documentElement.dataset.palette = next;
  } catch {
    document.documentElement.dataset.palette = fallback;
  }
})();
`.trim();
