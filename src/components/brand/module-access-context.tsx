"use client";

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import type { ModuleAccessDecision } from "@/services/modules/module-access-service";
import type { ModuleId } from "@/domain/modules/module-catalog";

interface ModuleAccessContextValue {
  access: Record<ModuleId, ModuleAccessDecision>;
  loading: boolean;
  refetch: () => Promise<void>;
}

const ModuleAccessContext = createContext<ModuleAccessContextValue | null>(null);

function initialAccess(): Record<ModuleId, ModuleAccessDecision> {
  const empty: ModuleAccessDecision = {
    moduleId: "FINANCIAL_CORE",
    canReadHistory: false,
    canWrite: false,
    canRunAutomation: false,
    canExport: false,
    canCreateReservation: false,
    reasons: [],
  };
  return {
    FINANCIAL_CORE: { ...empty, moduleId: "FINANCIAL_CORE" },
    BOOKINGS: { ...empty, moduleId: "BOOKINGS" },
    PREP: { ...empty, moduleId: "PREP" },
    INTELLIGENCE: { ...empty, moduleId: "INTELLIGENCE" },
  };
}

export function ModuleAccessProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [access, setAccess] = useState<Record<ModuleId, ModuleAccessDecision>>(initialAccess());
  const [loading, setLoading] = useState(true);

  const refetch = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/modules/access");
      if (response.ok) {
        const data = await response.json();
        if (data.access) {
          setAccess(data.access);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refetch();
  }, []);

  return (
    <ModuleAccessContext.Provider value={{ access, loading, refetch }}>
      {children}
    </ModuleAccessContext.Provider>
  );
}

export function useModuleAccess() {
  const context = useContext(ModuleAccessContext);
  if (!context) {
    throw new Error("useModuleAccess must be used within a ModuleAccessProvider");
  }
  return context;
}