"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { track } from "@/lib/gebruik/client";

/**
 * Als een pagina in het dashboard vastloopt: een melding in de huisstijl, met
 * de sidebar er nog omheen, in plaats van een leeg scherm. Telt ook mee in
 * Beheer > Gebruik (`fout_getoond`), zodat we zien welke tool vastloopt.
 */
export default function DashboardFout({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
    track("fout_getoond");
  }, [error]);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-2xl">
      <div className="alert alert--error flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
        <div className="space-y-3">
          <h1 className="font-heading text-xl uppercase tracking-wide">Er ging iets mis</h1>
          <p className="text-sm">
            Deze pagina kon niet worden getoond. Probeer het opnieuw; lukt het dan nog niet, laat het dan weten aan het
            Digital Marketing-team.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={reset} className="gap-1.5 font-heading uppercase tracking-wide">
              <RotateCcw className="h-3.5 w-3.5" />
              Opnieuw proberen
            </Button>
            <Button size="sm" variant="outline" asChild className="font-heading uppercase tracking-wide">
              <Link href="/dashboard">Naar het overzicht</Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
