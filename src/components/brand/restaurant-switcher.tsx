"use client";

// Restaurant switcher — shows the active restaurant/branch; dropdown to switch.
// Supports:
//   - Brand (standalone restaurant, parentId = null)
//   - Branch (sucursal, parentId = brandId)
//   - Max 2 levels: brand → branch (branches cannot have sub-branches)
//
// Switching calls POST /api/user/restaurants/active which sets an HTTP-only
// cookie read by requireTenantRestaurantId() on every API route.

import { useEffect, useState, useTransition } from "react";
import { Building2, Check, ChevronDown, GitBranch, Loader2, Plus, Store } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type RestaurantItem = {
  id: string;
  name: string;
  concept: string | null;
  parentId: string | null;
  role: string;
  isActive: boolean;
};

type ApiResponse = {
  restaurants: RestaurantItem[];
  activeRestaurantId: string | null;
};

type DialogMode = "restaurant" | "branch";

export function RestaurantSwitcher({ compact = false }: { compact?: boolean }) {
  const [items, setItems] = useState<RestaurantItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [switching, startSwitch] = useTransition();
  const [dialogMode, setDialogMode] = useState<DialogMode | null>(null);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);

  function loadRestaurants() {
    fetch("/api/user/restaurants")
      .then((r) => r.json())
      .then((data: ApiResponse) => {
        if (Array.isArray(data.restaurants)) {
          setItems(data.restaurants);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadRestaurants();
  }, []);

  const active = items.find((r) => r.isActive) ?? items[0] ?? {
    id: "demo-fonda-mexican",
    name: "Fonda Mexican",
    concept: null,
    parentId: null,
    role: "OWNER",
    isActive: true,
  };

  // The "brand" for branch creation:
  //   - if active is a branch → its parent is the brand
  //   - if active is standalone → it is the brand
  const activeBrandId = items.length > 0 ? active.parentId ?? active.id : null;

  function handleSwitch(restaurantId: string) {
    if (restaurantId === active?.id) return;
    startSwitch(async () => {
      const res = await fetch("/api/user/restaurants/active", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId }),
      });
      if (!res.ok) {
        toast.error("Failed to switch restaurant");
        return;
      }
      // Full page reload — resets all client state so every useEffect re-fetches
      // with the new restaurant cookie. Soft navigation (router.push+refresh)
      // preserves React state across the switch, causing stale data.
      window.location.assign("/admin");
    });
  }

  async function handleCreate() {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const body: { name: string; parentId?: string } = { name: newName.trim() };
      if (dialogMode === "branch" && activeBrandId) {
        body.parentId = activeBrandId;
      }

      const res = await fetch("/api/restaurants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const err = await res.json();
        toast.error(err.error ?? "Failed to create");
        return;
      }

      setDialogMode(null);
      setNewName("");
      toast.success(
        dialogMode === "branch" ? "Branch created" : "Restaurant created"
      );
      // Full page reload to the new restaurant context
      window.location.assign("/admin");
    } catch {
      toast.error("Network error");
    } finally {
      setCreating(false);
    }
  }

  if (loading) {
    return (
      <Button variant="outline" size="lg" data-testid="restaurant-switcher" className={compact ? "min-w-0 max-w-28 justify-between rounded-lg bg-white px-2 text-foreground sm:max-w-64 sm:px-4" : "max-w-44 justify-between rounded-lg bg-white text-foreground sm:max-w-64"}>
        <Building2 data-icon="inline-start" />
        <span className="truncate">Fonda Mexican</span>
        <ChevronDown data-icon="inline-end" />
      </Button>
    );
  }

  // Group: brands (parentId = null) + their branches
  const brands = items.filter((r) => !r.parentId);
  const branchesOf = (brandId: string) =>
    items.filter((r) => r.parentId === brandId);

  const triggerLabel = active
    ? active.parentId
      ? // branch: show "Brand › Branch"
        `${items.find((r) => r.id === active.parentId)?.name ?? ""} › ${active.name}`
      : active.name
    : "Select location";

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="lg"
            disabled={switching}
            data-testid="restaurant-switcher"
            className={compact ? "min-w-0 max-w-28 justify-between rounded-lg bg-white px-2 text-foreground sm:max-w-64 sm:px-4" : "max-w-44 justify-between rounded-lg bg-white text-foreground sm:max-w-64"}
          >
            {switching ? (
              <Loader2 data-icon="inline-start" className="animate-spin" />
            ) : (
              <Building2 data-icon="inline-start" />
            )}
            <span className="truncate">{triggerLabel}</span>
            <ChevronDown data-icon="inline-end" />
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" className="w-56">
          {brands.map((brand) => {
            const branches = branchesOf(brand.id);
            return (
              <div key={brand.id}>
                {/* Brand row — always shown, clickable */}
                <DropdownMenuItem
                  className="cursor-pointer gap-2 text-xs"
                  onClick={() => handleSwitch(brand.id)}
                >
                  <Store />
                  <span className="flex-1 truncate font-medium">{brand.name}</span>
                  {brand.isActive && <Check />}
                </DropdownMenuItem>

                {/* Branch rows — indented under brand */}
                {branches.map((branch) => (
                  <DropdownMenuItem
                    key={branch.id}
                    className="cursor-pointer gap-2 pl-7 text-xs"
                    onClick={() => handleSwitch(branch.id)}
                  >
                    <GitBranch />
                    <span className="flex-1 truncate">{branch.name}</span>
                    {branch.isActive && <Check />}
                  </DropdownMenuItem>
                ))}
              </div>
            );
          })}

          <DropdownMenuSeparator />

          <DropdownMenuLabel className="text-[10px] font-normal text-muted-foreground/60 uppercase tracking-wide">
            Add location
          </DropdownMenuLabel>

          <DropdownMenuItem
            className="cursor-pointer gap-2 text-xs"
            onClick={() => { setNewName(""); setDialogMode("restaurant"); }}
          >
            <Plus />
            New restaurant
          </DropdownMenuItem>

          <DropdownMenuItem
            className="cursor-pointer gap-2 text-xs"
            onClick={() => { setNewName(""); setDialogMode("branch"); }}
          >
            <GitBranch />
            New branch
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Create dialog — shared for restaurant + branch */}
      <Dialog
        open={dialogMode !== null}
        onOpenChange={(open) => { if (!open) setDialogMode(null); }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {dialogMode === "branch" ? "New branch" : "New restaurant"}
            </DialogTitle>
          </DialogHeader>

          <div className="flex flex-col gap-3 py-1">
            {dialogMode === "branch" && activeBrandId && (
              <p className="text-xs text-muted-foreground">
                Branch of{" "}
                <span className="font-medium text-foreground">
                  {items.find((r) => r.id === activeBrandId)?.name}
                </span>
              </p>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="new-location-name">
                {dialogMode === "branch" ? "Branch name" : "Restaurant name"}
              </Label>
              <Input
                id="new-location-name"
                value={newName}
                autoFocus
                onChange={(e) => setNewName(e.target.value)}
                placeholder={
                  dialogMode === "branch"
                    ? "e.g. Condesa, Roma, Polanco…"
                    : "e.g. Fonda Mexican"
                }
                onKeyDown={(e) => { if (e.key === "Enter") handleCreate(); }}
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDialogMode(null)}
              disabled={creating}
            >
              Cancel
            </Button>
            <Button
              onClick={handleCreate}
              disabled={creating || !newName.trim()}
            >
              {creating && <Loader2 className="mr-1 size-3.5 animate-spin" />}
              {creating ? "Creating…" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
