"use client";

import { Check, Loader2, Send, X } from "lucide-react";

import { formatAnswer } from "@/components/chat-opmaak";
import { Button } from "@/components/ui/button";
import type { Aanbeveling, AanbevelingStatus, Besluit } from "@/lib/yves/analyse";
import { cn } from "@/lib/utils";

import { datumTijd } from "./analyse-status";

/**
 * Het kaartje om over een wijziging te beslissen: een aanbeveling uit de
 * analyse, of een voorstel uit de chat. Doorvoeren vraagt om bevestiging en
 * toont wat er precies naar Meta gaat.
 */

export const STATUS_LABEL: Record<Exclude<AanbevelingStatus, "open">, string> = {
  doorgevoerd: "Doorgevoerd",
  mislukt: "Mislukt",
  zelf_gedaan: "Zelf gedaan",
  afgewezen: "Afgewezen",
};

/** Een besluit over een voorstel uit de chat naar de server; geeft het bijgewerkte voorstel terug. */
export async function beslisOverVoorstel(id: string, besluit: Besluit): Promise<Aanbeveling> {
  const res = await fetch("/api/yves/paid-ads/aanbevelingen", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bron: "chat", id, besluit }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || "Het besluit kon niet worden opgeslagen.");
  return body.aanbeveling as Aanbeveling;
}

export function AkkoordKaart({
  a,
  bezig,
  onBesluit,
  fout,
}: {
  a: Aanbeveling;
  bezig: boolean;
  onBesluit: (id: string, besluit: Besluit) => void;
  /** Een foutmelding bij het laatste besluit over deze kaart. */
  fout?: string | null;
}) {
  const open = a.status === "open" || a.status === "mislukt";
  const kanDoorvoeren = a.uitvoering === "doorvoeren" && Boolean(a.argumenten);

  function doorvoeren() {
    const tekst = [
      "Deze wijziging doorvoeren in Meta?",
      a.wijziging || a.titel,
      `${a.advertentieset} (${a.advertentiesetId || "zonder ID"})`,
      `Naar Meta (budget in centen): ${JSON.stringify(a.argumenten)}`,
    ].join("\n\n");
    if (window.confirm(tekst)) onBesluit(a.id, "doorvoeren");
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

      {fout && <div className="alert alert--error mt-3 text-sm">{fout}</div>}
      {open && (
        <div className="mt-4 flex flex-wrap gap-2">
          {kanDoorvoeren && (
            <Button size="sm" onClick={doorvoeren} disabled={bezig}>
              {bezig ? <Loader2 className="animate-spin" /> : <Send />}
              {a.status === "mislukt" ? "Opnieuw doorvoeren" : "Doorvoeren"}
            </Button>
          )}
          {(!kanDoorvoeren || a.status === "mislukt") && (
            <Button size="sm" variant="outline" onClick={() => onBesluit(a.id, "gedaan")} disabled={bezig}>
              <Check />
              Zelf gedaan
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => onBesluit(a.id, "afwijzen")} disabled={bezig}>
            <X />
            Afwijzen
          </Button>
        </div>
      )}
    </article>
  );
}
