import { useEffect } from "react";

/** Calls `handler` when Escape is pressed while `active` is true. */
export function useEscapeKey(handler: (() => void) | undefined, active = true) {
  useEffect(() => {
    if (!active || !handler) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") handler(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handler, active]);
}
