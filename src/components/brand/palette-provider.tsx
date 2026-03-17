"use client";

import {
  createContext,
  startTransition,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  APP_PALETTES,
  DEFAULT_PALETTE,
  PALETTE_STORAGE_KEY,
  isAppPaletteId,
  type AppPaletteId,
} from "@/lib/palette";

type PaletteContextValue = {
  palette: AppPaletteId;
  setPalette: (palette: AppPaletteId) => void;
  palettes: typeof APP_PALETTES;
};

const PaletteContext = createContext<PaletteContextValue | null>(null);

function readInitialPalette(): AppPaletteId {
  if (typeof document !== "undefined") {
    const domPalette = document.documentElement.dataset.palette;
    if (isAppPaletteId(domPalette)) return domPalette;
  }

  if (typeof window !== "undefined") {
    try {
      const stored = window.localStorage.getItem(PALETTE_STORAGE_KEY);
      if (isAppPaletteId(stored)) return stored;
    } catch {}
  }

  return DEFAULT_PALETTE;
}

function applyPalette(palette: AppPaletteId) {
  document.documentElement.dataset.palette = palette;
}

export function PaletteProvider({ children }: { children: ReactNode }) {
  const [palette, setPaletteState] = useState<AppPaletteId>(readInitialPalette);

  useEffect(() => {
    applyPalette(palette);
    try {
      window.localStorage.setItem(PALETTE_STORAGE_KEY, palette);
    } catch {}
  }, [palette]);

  function setPalette(nextPalette: AppPaletteId) {
    startTransition(() => {
      setPaletteState(nextPalette);
    });
  }

  return (
    <PaletteContext.Provider value={{ palette, setPalette, palettes: APP_PALETTES }}>
      {children}
    </PaletteContext.Provider>
  );
}

export function usePalette() {
  const context = useContext(PaletteContext);
  if (!context) {
    throw new Error("usePalette must be used within PaletteProvider");
  }

  return context;
}
