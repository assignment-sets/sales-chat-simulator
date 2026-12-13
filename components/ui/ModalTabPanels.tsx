"use client";

import React, { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface ModalTabPanel<T extends string> {
  value: T;
  content: React.ReactNode;
}

export interface ModalTabPanelsProps<T extends string> {
  activeTab: T;
  tabs: readonly ModalTabPanel<T>[];
  panelClassName?: string;
  className?: string;
}

/**
 * Fixed-frame tabbed panel viewport powered by `transitions-dev` (`08-page-side-by-side`).
 * Keeps all panels within a locked modal container, disables slide/blur on initial paint,
 * glides horizontally on tab switch, resets scroll position, and marks inactive panels `inert`.
 */
export function ModalTabPanels<T extends string>({
  activeTab,
  tabs,
  panelClassName = "px-5 py-5 sm:px-6 sm:py-6",
  className,
}: ModalTabPanelsProps<T>) {
  const initialTabRef = useRef(activeTab);
  const [hasSwitched, setHasSwitched] = useState(false);
  const panelRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!hasSwitched && activeTab !== initialTabRef.current) {
      setHasSwitched(true);
    }
    const activePanel = panelRefs.current[activeTab];
    if (activePanel) {
      activePanel.scrollTop = 0;
    }
  }, [activeTab, hasSwitched]);

  const activeIndex = tabs.findIndex((t) => t.value === activeTab);

  return (
    <div
      className={cn("t-page-slide relative h-full w-full overflow-hidden", className)}
      style={
        hasSwitched
          ? undefined
          : ({ "--page-exit-enabled": 0 } as React.CSSProperties)
      }
    >
      {tabs.map((tab, index) => {
        const isActive = tab.value === activeTab;
        const pos =
          isActive
            ? "active"
            : index < activeIndex
              ? "before"
              : "after";

        return (
          <div
            key={tab.value}
            ref={(el) => {
              panelRefs.current[tab.value] = el;
            }}
            role="tabpanel"
            data-page-pos={pos}
            aria-hidden={!isActive}
            inert={!isActive ? true : undefined}
            className={cn(
              "t-page modal-scroll overflow-y-auto overscroll-contain",
              panelClassName
            )}
          >
            {tab.content}
          </div>
        );
      })}
    </div>
  );
}
