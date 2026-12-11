"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

import { track, zetMetenAan } from "@/lib/gebruik/client";

/**
 * Meet elke paginaweergave in het dashboard, voor elke tool, ook nieuwe: hij
 * staat in `app/dashboard/layout.tsx` en ziet elke wissel van pagina.
 * `aan` komt van de server (Beheer > Gebruik); staat meten uit, dan gaat er
 * niets weg. Zie `docs/gebruik.md`.
 */
export function GebruikTracker({ aan }: { aan: boolean }) {
  const pathname = usePathname();
  const vorige = useRef<string | null>(null);

  useEffect(() => {
    zetMetenAan(aan);
  }, [aan]);

  useEffect(() => {
    if (!aan || !pathname || vorige.current === pathname) return;
    vorige.current = pathname;
    track("pagina_bekeken");
  }, [aan, pathname]);

  return null;
}
