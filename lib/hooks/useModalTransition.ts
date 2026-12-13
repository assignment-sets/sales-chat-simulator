"use client";

import { useEffect, useRef, useState } from "react";
import { parseCssMs } from "@/components/public/transitions/utils";

export type ModalPhase = "opening" | "open" | "closing";

/**
 * Lifecycle hook for `transitions-dev` `06-modal` (`.t-modal` / `.t-modal-backdrop`).
 * Keeps closed modals unmounted on initial render while letting exit transitions finish before unmount.
 */
export function useModalTransition(isOpen: boolean) {
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [phase, setPhase] = useState<ModalPhase>(isOpen ? "open" : "closing");
  const isRenderedRef = useRef(isOpen);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (isOpen) {
      isRenderedRef.current = true;
      setShouldRender(true);
      setPhase("opening");
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = requestAnimationFrame(() => {
          setPhase("open");
          rafRef.current = null;
        });
      });
      return;
    }

    if (isRenderedRef.current) {
      setPhase("closing");
      const closeMs = parseCssMs("--modal-close-dur", 150);
      timerRef.current = setTimeout(() => {
        isRenderedRef.current = false;
        setShouldRender(false);
        timerRef.current = null;
      }, closeMs);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return {
    shouldRender,
    phase,
    modalStateClass:
      phase === "open" ? "is-open" : phase === "closing" ? "is-closing" : "",
  };
}
