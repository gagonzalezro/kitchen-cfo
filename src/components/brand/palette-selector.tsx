"use client";

import { Palette } from "lucide-react";
import { usePalette } from "@/components/brand/palette-provider";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function PaletteSelector() {
  const { palette, setPalette, palettes } = usePalette();
  const activePalette = palettes.find((item) => item.id === palette) ?? palettes[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="h-10 rounded-2xl gap-2 border-white/14 bg-black/10 px-3.5 text-white shadow-none transition-[background-color,border-color,color,transform] duration-200 hover:-translate-y-px hover:border-white/22 hover:bg-white/10 hover:text-white"
          aria-label={`Selected palette: ${activePalette.label}`}
        >
          <Palette data-icon="inline-start" />
          <span className="hidden text-sm sm:inline">{activePalette.label}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel>Color palette</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup
          value={palette}
          onValueChange={(value) => {
            if (value === "current" || value === "kitchen") {
              setPalette(value);
            }
          }}
        >
          {palettes.map((item) => (
            <DropdownMenuRadioItem key={item.id} value={item.id}>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="font-medium">{item.label}</span>
                <span className="text-xs leading-5 text-muted-foreground">
                  {item.description}
                </span>
              </div>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
