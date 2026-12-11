"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";

import type { MetaToolOverzicht } from "@/lib/yves/meta-mcp";
import { cn } from "@/lib/utils";

type Stand =
  | { status: "laden" }
  | { status: "fout"; fout: string; allowlist: string[] }
  | ({ status: "klaar"; ms: number; allowlist: string[] } & MetaToolOverzicht);

const SOORT_LABEL = { leest: "Leest", schrijft: "Schrijft", onbekend: "Zegt niets" } as const;

/**
 * De tools die de MCP-server van Meta nu aanbiedt, en welke daarvan op de
 * allowlist staan. Lukt het ophalen, dan neemt Meta het token van de system
 * user aan; dat was een open punt.
 */
export function MetaTools() {
  const [stand, setStand] = useState<Stand>({ status: "laden" });

  const haalOp = useCallback(async () => {
    setStand({ status: "laden" });
    try {
      const res = await fetch("/api/yves/paid-ads/tools", { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStand({ status: "fout", fout: body.error || "Ophalen mislukt.", allowlist: body.allowlist ?? [] });
        return;
      }
      setStand({ status: "klaar", ...body });
    } catch {
      setStand({ status: "fout", fout: "Ophalen mislukt. Controleer je verbinding.", allowlist: [] });
    }
  }, []);

  useEffect(() => {
    haalOp();
  }, [haalOp]);

  return (
    <section className="rounded-md border border-border bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg uppercase leading-tight">Tools bij Meta</h2>
          <p className="text-xs text-muted-foreground">
            Wat de MCP-server van Meta aanbiedt. Alleen tools op de allowlist (<code>lib/yves/meta-mcp.ts</code>) kan
            de assistent gebruiken.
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
          <Loader2 className="h-4 w-4 animate-spin" /> Tools ophalen bij Meta…
        </p>
      )}

      {stand.status === "fout" && (
        <div className="alert alert--error mt-4 text-sm">
          <p>
            <strong>Meta gaf geen tools.</strong> {stand.fout}
          </p>
          <p className="mt-1">
            Werkt het token van de system user niet, zet dan de app-rol van <code>psv-ads-mcp</code> op &quot;App
            ontwikkelen&quot;, of gebruik een user token.
          </p>
        </div>
      )}

      {stand.status === "klaar" && (
        <div className="mt-4 space-y-3">
          <p className="text-sm">
            Meta neemt het token aan: <strong>{stand.tools.length} tools</strong> in {(stand.ms / 1000).toFixed(1)} s.{" "}
            {stand.allowlist.length === 0 ? (
              <span className="text-warning">
                De allowlist is nog leeg, dus de assistent kan nog niets. Geef door welke tools aan moeten.
              </span>
            ) : (
              <>
                {stand.tools.filter((t) => t.toegestaan).length} van de {stand.allowlist.length} op de allowlist staan
                aan.
              </>
            )}
          </p>
          {stand.onbekend.length > 0 && (
            <div className="alert alert--warning text-sm">
              Op de allowlist, maar onbekend bij Meta (tikfout of hernoemd):{" "}
              {stand.onbekend.map((n, i) => (
                <span key={n}>
                  {i > 0 && ", "}
                  <code className="font-mono">{n}</code>
                </span>
              ))}
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="py-2 pr-3 font-heading uppercase tracking-wide">Tool</th>
                  <th className="py-2 pr-3 font-heading uppercase tracking-wide">Wat Meta zegt</th>
                  <th className="py-2 pr-3 font-heading uppercase tracking-wide">Soort</th>
                  <th className="py-2 font-heading uppercase tracking-wide">Assistent</th>
                </tr>
              </thead>
              <tbody>
                {stand.tools.map((t) => (
                  <tr key={t.name} className="border-b border-border align-top last:border-0">
                    <td className="py-2 pr-3">
                      <code className="font-mono text-xs">{t.name}</code>
                    </td>
                    <td className="py-2 pr-3 text-xs text-muted-foreground">{t.title ? `${t.title}. ` : ""}{t.description}</td>
                    <td className="whitespace-nowrap py-2 pr-3 text-xs">
                      <span className={cn(t.soort === "schrijft" && "text-warning")}>{SOORT_LABEL[t.soort]}</span>
                    </td>
                    <td className="whitespace-nowrap py-2 text-xs">
                      {t.toegestaan ? <span className="tag">Aan</span> : <span className="text-muted-foreground">Uit</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
