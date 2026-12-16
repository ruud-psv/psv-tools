"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";

import type { LogRegel } from "@/lib/yves/logboek";
import { cn } from "@/lib/utils";

import { datumTijd } from "./analyse-status";

type Stand = { status: "laden" } | { status: "fout"; fout: string } | { status: "klaar"; regels: LogRegel[] };

const BRON_LABEL: Record<LogRegel["bron"], string> = {
  chat: "Chat",
  voorstel: "Voorstel uit chat",
  aanbeveling: "Aanbeveling",
  planning: "Planning",
};

/**
 * Alle wijzigingen die via deze pagina in het advertentieaccount zijn gedaan:
 * concepten uit de chat en doorgevoerde aanbevelingen, ook wat mislukte.
 * Wijzigingen in Ads Manager zelf staan in het activiteitenlogboek van Meta.
 */
export function Logboek() {
  const [stand, setStand] = useState<Stand>({ status: "laden" });

  const haalOp = useCallback(async () => {
    setStand({ status: "laden" });
    try {
      const res = await fetch("/api/yves/paid-ads/logboek", { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Het logboek kon niet worden gelezen.");
      setStand({ status: "klaar", regels: body.regels ?? [] });
    } catch (err) {
      setStand({ status: "fout", fout: err instanceof Error ? err.message : "Het logboek kon niet worden gelezen." });
    }
  }, []);

  useEffect(() => {
    haalOp();
  }, [haalOp]);

  return (
    <section className="rounded-md border border-border bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg uppercase leading-tight">Logboek</h2>
          <p className="text-xs text-muted-foreground">
            Wat er via deze pagina in account PSV is aangemaakt of doorgevoerd, ook wat Meta weigerde. Wijzigingen in Ads
            Manager zelf vraag je op in de chat (&quot;Wat is er deze week gewijzigd?&quot;).
          </p>
        </div>
        <button
          type="button"
          onClick={haalOp}
          disabled={stand.status === "laden"}
          className="inline-flex shrink-0 items-center gap-1.5 font-heading text-xs uppercase tracking-wide text-muted-foreground hover:text-foreground disabled:opacity-50"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", stand.status === "laden" && "animate-spin")} />
          Opnieuw
        </button>
      </div>

      {stand.status === "laden" && (
        <p className="mt-4 inline-flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Logboek ophalen…
        </p>
      )}
      {stand.status === "fout" && <div className="alert alert--error mt-4 text-sm">{stand.fout}</div>}
      {stand.status === "klaar" && stand.regels.length === 0 && (
        <p className="mt-4 text-sm text-muted-foreground">Er is nog niets gewijzigd via deze pagina.</p>
      )}
      {stand.status === "klaar" && stand.regels.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-heading uppercase tracking-wide">Wanneer</th>
                <th className="py-2 pr-3 font-heading uppercase tracking-wide">Wie</th>
                <th className="py-2 pr-3 font-heading uppercase tracking-wide">Via</th>
                <th className="py-2 pr-3 font-heading uppercase tracking-wide">Wat</th>
                <th className="py-2 font-heading uppercase tracking-wide">Resultaat</th>
              </tr>
            </thead>
            <tbody>
              {stand.regels.map((r) => (
                <tr key={r.id} className="border-b border-border align-top last:border-0">
                  <td className="whitespace-nowrap py-2 pr-3 text-xs">{datumTijd(r.tijd)}</td>
                  <td className="py-2 pr-3 text-xs">{r.door}</td>
                  <td className="py-2 pr-3 text-xs">{BRON_LABEL[r.bron]}</td>
                  <td className="py-2 pr-3">
                    {r.wat}
                    <details className="mt-1 text-xs">
                      <summary className="cursor-pointer text-muted-foreground">Details</summary>
                      <p className="mt-1">
                        <code className="font-mono">{r.tool}</code>
                      </p>
                      <pre className="mt-1 max-w-xl overflow-x-auto whitespace-pre-wrap break-all rounded-md bg-muted p-2 font-mono">
                        {r.invoer}
                      </pre>
                      {r.melding && <p className="mt-1">Meta gaf: {r.melding}</p>}
                    </details>
                  </td>
                  <td className="whitespace-nowrap py-2 text-xs">
                    <span className={r.gelukt ? "text-success" : "text-error"}>{r.gelukt ? "Gelukt" : "Mislukt"}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
