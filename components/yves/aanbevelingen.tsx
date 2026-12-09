"use client";

import { Check, Loader2, Send, X } from "lucide-react";

import { formatAnswer } from "@/components/chat-opmaak";
import { Button } from "@/components/ui/button";
import type { Aanbeveling, AanbevelingStatus } from "@/lib/yves/analyse";
import { cn } from "@/lib/utils";

import { AnalyseBalk, datumTijd, type AnalyseStand } from "./analyse-status";

const STATUS_LABEL: Record<Exclude<AanbevelingStatus, "open">, string> = {
  doorgevoerd: "Doorgevoerd",
  mislukt: "Mislukt",
  zelf_gedaan: "Zelf gedaan",
  afgewezen: "Afgewezen",
};

/**
 * Aanbevelingen per advertentieset uit de laatste analyse. Per aanbeveling
 * beslis je zelf: doorvoeren (alleen als Meta het niet blokkeert), gedaan
 * (zelf in Ads Manager) of afwijzen.
 */
export function Aanbevelingen({ stand }: { stand: AnalyseStand }) {
  const { analyse } = stand;
  return (
    <div className="space-y-4">
      <AnalyseBalk stand={stand} />
      {stand.laden ? (
        <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Laatste analyse ophalen…
        </p>
      ) : !analyse ? (
        <p className="text-sm text-muted-foreground">Nog geen analyse. Start er hierboven een.</p>
      ) : (
        <>
          {analyse.samenvatting && (
            <div className="border-l-2 border-psv-red-primary pl-3 text-sm leading-relaxed">
              {formatAnswer(analyse.samenvatting)}
            </div>
          )}
          {analyse.aanbevelingen.length === 0 ? (
            <p className="text-sm text-muted-foreground">Geen aanbevelingen in deze analyse.</p>
          ) : (
            analyse.aanbevelingen.map((a) => <Kaart key={a.id} a={a} stand={stand} />)
          )}
        </>
      )}
    </div>
  );
}

function Kaart({ a, stand }: { a: Aanbeveling; stand: AnalyseStand }) {
  const open = a.status === "open" || a.status === "mislukt";
  const bezig = stand.bezigMet === a.id;
  const kanDoorvoeren = a.uitvoering === "doorvoeren" && Boolean(a.argumenten);

  function doorvoeren() {
    const tekst = [
      "Deze wijziging doorvoeren in Meta?",
      a.wijziging || a.titel,
      `${a.advertentieset} (${a.advertentiesetId || "zonder ID"})`,
      `Naar Meta (budget in centen): ${JSON.stringify(a.argumenten)}`,
    ].join("\n\n");
    if (window.confirm(tekst)) stand.besluit(a.id, "doorvoeren");
  }

  return (
    <article className={cn("rounded-md border border-border bg-card p-4 sm:p-5", !open && "opacity-80")}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {kanDoorvoeren ? (
          <span className="tag">Doorvoeren kan</span>
        ) : (
          <span className="tag tag--outlined">Zelf in Ads Manager</span>
        )}
        {a.status !== "open" && (
          <span className={cn("tag", a.status === "mislukt" ? "tag--black" : "tag--gold")}>{STATUS_LABEL[a.status]}</span>
        )}
      </div>
      <p className="font-bold">{a.titel}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {[a.campagne, a.advertentieset].filter(Boolean).join(" › ")}
        {a.advertentiesetId && ` · ${a.advertentiesetId}`}
        {a.dagenOnline > 0 && ` · ${a.dagenOnline} dagen online`}
      </p>
      {a.onderbouwing && <div className="mt-3 text-sm leading-relaxed">{formatAnswer(a.onderbouwing)}</div>}
      {a.wijziging && (
        <p className="mt-2 text-sm">
          <strong>Wijziging:</strong> {a.wijziging}
        </p>
      )}
      {kanDoorvoeren && (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer text-muted-foreground">Wat er naar Meta gaat</summary>
          <pre className="mt-1 overflow-x-auto rounded-md bg-muted p-2 font-mono">{JSON.stringify(a.argumenten, null, 2)}</pre>
        </details>
      )}

      {a.status === "mislukt" && a.melding && (
        <div className="alert alert--error mt-3 text-sm">Meta gaf: {a.melding}</div>
      )}
      {!open && a.besluitOp && (
        <p className="mt-3 text-xs text-muted-foreground">
          {STATUS_LABEL[a.status as Exclude<AanbevelingStatus, "open">]} door {a.besluitDoor} op {datumTijd(a.besluitOp)}
          {a.status === "doorgevoerd" && a.melding ? `. Meta gaf: ${a.melding}` : ""}
        </p>
      )}

      {open && (
        <div className="mt-4 flex flex-wrap gap-2">
          {kanDoorvoeren && (
            <Button size="sm" onClick={doorvoeren} disabled={bezig}>
              {bezig ? <Loader2 className="animate-spin" /> : <Send />}
              {a.status === "mislukt" ? "Opnieuw doorvoeren" : "Doorvoeren"}
            </Button>
          )}
          {(!kanDoorvoeren || a.status === "mislukt") && (
            <Button size="sm" variant="outline" onClick={() => stand.besluit(a.id, "gedaan")} disabled={bezig}>
              <Check />
              Zelf gedaan
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => stand.besluit(a.id, "afwijzen")} disabled={bezig}>
            <X />
            Afwijzen
          </Button>
        </div>
      )}
    </article>
  );
}
