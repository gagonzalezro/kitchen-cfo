"use client";

// Restaurant switcher — shows current restaurant name, dropdown to switch.
// V1: most users have 1 restaurant. The switcher only renders the dropdown
// trigger when there are 2+ restaurants.

import { useEffect, useState } from "react";
import { Building2, Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type RestaurantOption = {
  id: string;
  name: string;
  concept: string | null;
  role: string;
};

export function RestaurantSwitcher() {
  const [restaurants, setRestaurants] = useState<RestaurantOption[]>([]);
  const [current, setCurrent] = useState<string | undefined>();

  useEffect(() => {
    fetch("/api/user/restaurants")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          setRestaurants(data);
          setCurrent(data[0].id);
        }
      })
      .catch(() => {});
  }, []);

  // Don't render anything until loaded
  if (restaurants.length === 0) return null;

  // Single restaurant — just show the name
  if (restaurants.length === 1) {
    return (
      <div className="flex items-center gap-2 text-sm">
        <Building2 className="size-3.5 text-muted-foreground" />
        <span className="font-medium truncate max-w-[160px]">{restaurants[0].name}</span>
      </div>
    );
  }

  // Multi-restaurant — show dropdown
  return (
    <Select value={current} onValueChange={(v) => {
      setCurrent(v);
      // In a full implementation, this would update context/cookie and reload.
      // For V1, we show the UI affordance — actual switching requires backend support.
      window.location.reload();
    }}>
      <SelectTrigger className="h-8 w-[180px] text-xs">
        <Building2 className="mr-1 size-3.5" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {restaurants.map((r) => (
          <SelectItem key={r.id} value={r.id}>
            {r.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
