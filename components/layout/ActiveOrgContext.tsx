"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import type { Organization } from "@/lib/tenant";

interface ActiveOrgContextValue {
  activeOrg?: Organization;
  ensureActiveOrg: () => Promise<Organization | null>;
}

const ActiveOrgContext = createContext<ActiveOrgContextValue>({
  ensureActiveOrg: async () => null,
});

export function ActiveOrgProvider({
  activeOrg: initialActiveOrg,
  children,
}: {
  activeOrg?: Organization;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [activeOrg, setActiveOrg] = useState<Organization | undefined>(initialActiveOrg);
  const activeOrgRef = useRef<Organization | undefined>(initialActiveOrg);
  const inFlightRef = useRef<Promise<Organization | null> | null>(null);
  const autoTriedRef = useRef(false);

  useEffect(() => {
    setActiveOrg(initialActiveOrg);
    activeOrgRef.current = initialActiveOrg;
    if (initialActiveOrg?.id) {
      autoTriedRef.current = false;
    }
  }, [initialActiveOrg]);

  const ensureActiveOrg = useCallback(async (): Promise<Organization | null> => {
    if (activeOrgRef.current?.id) {
      return activeOrgRef.current;
    }

    if (inFlightRef.current) {
      return inFlightRef.current;
    }

    const request = (async () => {
      try {
        const res = await fetch("/api/organizations", { cache: "no-store" });
        if (!res.ok) return null;
        const data = await res.json().catch(() => null);
        const resolved = data?.active_organization as Organization | undefined;
        if (!resolved?.id) return null;

        activeOrgRef.current = resolved;
        setActiveOrg(resolved);
        router.refresh();
        return resolved;
      } catch {
        return null;
      } finally {
        inFlightRef.current = null;
      }
    })();

    inFlightRef.current = request;
    return request;
  }, [router]);

  useEffect(() => {
    if (initialActiveOrg?.id || activeOrgRef.current?.id || autoTriedRef.current) {
      return;
    }
    autoTriedRef.current = true;
    void ensureActiveOrg();
  }, [initialActiveOrg?.id, ensureActiveOrg]);

  const value = useMemo(
    () => ({ activeOrg, ensureActiveOrg }),
    [activeOrg, ensureActiveOrg]
  );

  return (
    <ActiveOrgContext.Provider value={value}>
      {children}
    </ActiveOrgContext.Provider>
  );
}

export function useActiveOrg() {
  return useContext(ActiveOrgContext);
}
