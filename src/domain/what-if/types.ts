import type { WeeklyMetricsJSON } from "@/domain/types";

export type WhatIfAssumption =
  | {
      id: string;
      type: "ingredient_price";
      ingredientId: string;
      nextUnitCost: number;
    }
  | {
      id: string;
      type: "portion_change";
      ingredientId: string;
      deltaPct: number;
    }
  | {
      id: string;
      type: "ingredient_yield";
      ingredientId: string;
      nextYieldPct: number;
    }
  | {
      id: string;
      type: "menu_price";
      posItemId: string;
      deltaPct: number;
    }
  | {
      id: string;
      type: "supplier_change";
      ingredientId: string;
      supplierId?: string;
      nextUnitCost: number;
      supplierLabel?: string;
      supplierSource?: "purchase_history" | "pack_price";
    }
  | {
      id: string;
      type: "sales_volume";
      posItemId: string;
      deltaPct: number;
    }
  | {
      id: string;
      type: "food_cost_target";
      nextTargetPct: number;
    };

export interface WhatIfMetricDelta {
  salesTotal: number;
  foodCostRealAud: number;
  foodCostRealPct: number;
  foodCostTheoreticalAud: number;
  foodCostTheoreticalPct: number;
  varianceAud: number | null;
  variancePct: number | null;
  recoverableMarginAud: number;
  totalPurchaseExcessAud: number | null;
}

export interface WhatIfActionSummary {
  title: string;
  owner: "Owner" | "Kitchen" | "Shared";
  due: "Today" | "This week" | "Before next order" | "Before next report";
  priority: "critical" | "notable" | "stable";
  impactAud: number;
}

export interface WhatIfProjection {
  projectedMetrics: WeeklyMetricsJSON;
  delta: WhatIfMetricDelta;
  projectedActions: WhatIfActionSummary[];
  simulatedAt: string;
}

export interface WhatIfOption {
  id: string;
  name: string;
}

export interface WhatIfSupplierOption {
  id: string;
  ingredientId: string;
  supplierId: string;
  supplierName: string;
  nextUnitCost: number;
  source: "purchase_history" | "pack_price";
  detail: string;
}

export interface WhatIfScenarioRecord {
  id: string;
  name: string;
  notes: string | null;
  assumptions: WhatIfAssumption[];
  projection: WhatIfProjection;
  createdAt: string;
  updatedAt: string;
}
