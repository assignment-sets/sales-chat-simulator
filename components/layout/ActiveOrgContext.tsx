"use client";

import React, { createContext, useContext, useMemo } from "react";
import type { Organization } from "@/lib/tenant";

interface ActiveOrgContextValue {
  activeOrg?: Organization;
}

const ActiveOrgContext = createContext<ActiveOrgContextValue>({});

export function ActiveOrgProvider({
  activeOrg,
  children,
}: {
  activeOrg?: Organization;
  children: React.ReactNode;
}) {
  const value = useMemo(() => ({ activeOrg }), [activeOrg]);
  return (
    <ActiveOrgContext.Provider value={value}>
      {children}
    </ActiveOrgContext.Provider>
  );
}

export function useActiveOrg() {
  return useContext(ActiveOrgContext);
}
