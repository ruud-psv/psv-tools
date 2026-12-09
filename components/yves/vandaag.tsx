"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { formatAnswer } from "@/components/chat-opmaak";
import type { Besluit, Voorstel } from "@/lib/yves/analyse";
import type { LogRegel } from "@/lib/yves/logboek";
import { isOpen } from "@/lib/yves/werklijst";

import { beslisOverVoorstel } from "./akkoord-kaart";
import { AnalyseBalk, datumTijd, type AnalyseStand } from "./analyse-status";
import { Werklijst, type WerkItem } from "./werklijst";

const DAG_MS = 24 * 60 * 60 * 1000;

function vanVandaag(iso: string): boolean {
  const opties = { timeZone: "Europe/Amsterdam" } as const;
  return new Date(iso).toLocaleDateString("nl-NL", opties) === new Date().toLocaleDateString("nl-NL", opties);
}

function recent(iso: string | undefined): boolean {
  return Boolean(iso) && Date.now() - new Date(iso!).getTime() < DAG_MS;
}

/**
 * Het startpunt voor elke dag: de analyse van vanochtend, de werklijst met
 * wat nog openstaat (voorstellen uit de chat en aanbevelingen), wat al is
 * afgehandeld, en wat er de afgelopen 24 uur is doorgevoerd.
 */
export function Vandaag({ stand }: { stand: AnalyseStand }) {
  const [voorstellen, setVoorstellen] = useState<Voorstel[]>([]);
  const [logboek, setLogboek] = useState<LogRegel[]>([]);
  const [fout, setFout] = useState<string | null>(null);
  const [bezigMet, setBezigMet] = useState<string | null>(null);

  useEffect(() => {
    const lees = async (pad: string) => {
      const r = await fetch(pad, { cache: "no-store" });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || "Ophalen mislukt.");
      return b;
    };
    lees("/api/yves/paid-ads/voorstellen")
      .then((b) => setVoorstellen(b.voorstellen ?? []))
      .catch((err) => setFout(err instanceof Error ? err.message : "De voorstellen konden niet worden gelezen."));
    lees("/api/yves/paid-ads/logboek")
      .then((b) => setLogboek(b.regels ?? []))
      .catch(() => {});
  }, []);

  const beslis = useCallback(
    async (item: WerkItem, besluit: Besluit) => {
      if (item.bron === "analyse") return stand.besluit(item.a.id, besluit);
      setBezigMet(item.a.id);
      setFout(null);
      try {
        const nieuw = await beslisOverVoorstel(item.a.id, besluit);
        setVoorstellen((v) => v.map((x) => (x.id === item.a.id ? { ...x, ...nieuw } : x)));
      } catch (err) {
        setFout(err instanceof Error ? err.message : "Het besluit kon niet worden opgeslagen.");
      } finally {
        setBezigMet(null);
      }
    },
    [stand]
  );

  const analyse = stand.analyse;
  const items: WerkItem[] = [
    ...voorstellen.map((a) => ({ a, bron: "chat" as const })),
    ...(analyse?.aanbevelingen ?? []).map((a) => ({ a, bron: "analyse" as const })),
  ];
  const open = items.filter((i) => isOpen(i.a));
  // Afgehandeld: alles uit de analyse, en voorstellen van het afgelopen etmaal.
  const afgehandeld = items.filter((i) => !isOpen(i.a) && (i.bron === "analyse" || recent(i.a.besluitOp)));
  const doorgevoerd = logboek.filter((r) => r.gelukt && recent(r.tijd));
  const oud = analyse && !vanVandaag(analyse.gemaakt);

  return (
    <div className="space-y-4">
      <AnalyseBalk stand={stand} />
      {oud && !stand.bezig && (
        <div className="alert alert--warning text-sm">
          De laatste analyse is van {datumTijd(analyse.gemaakt)}. De analyse van vanochtend is er nog niet; start er hierboven
          een als je niet wilt wachten.
        </div>
      )}
      {fout && <div className="alert alert--error text-sm">{fout}</div>}

      {stand.laden ? (
        <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Werklijst ophalen…
        </p>
      ) : (
        <>
          {analyse?.samenvatting && (
            <div className="border-l-2 border-psv-red-primary pl-3 text-sm leading-relaxed">{formatAnswer(analyse.samenvatting)}</div>
          )}

          <section className="space-y-2">
            <h2 className="font-heading text-lg uppercase leading-tight">
              Werklijst{open.length ? ` (${open.length})` : ""}
            </h2>
            {open.length ? (
              <Werklijst items={open} onBesluit={beslis} bezigMet={bezigMet ?? stand.bezigMet} />
            ) : (
              <p className="text-sm text-muted-foreground">
                {analyse ? "Niets meer open. Alles is afgehandeld." : "Nog geen analyse. Start er hierboven een."}
              </p>
            )}
          </section>

          {afgehandeld.length > 0 && (
            <details className="space-y-2">
              <summary className="cursor-pointer font-heading text-sm uppercase tracking-wide text-muted-foreground">
                Afgehandeld ({afgehandeld.length})
              </summary>
              <div className="mt-2">
                <Werklijst items={afgehandeld} onBesluit={beslis} bezigMet={null} selecteerbaar={false} />
              </div>
            </details>
          )}

          {doorgevoerd.length > 0 && (
            <section className="space-y-1">
              <h2 className="font-heading text-sm uppercase tracking-wide text-muted-foreground">
                Doorgevoerd in de afgelopen 24 uur
              </h2>
              <ul className="space-y-0.5 text-sm">
                {doorgevoerd.map((r) => (
                  <li key={r.id}>
                    <span className="text-muted-foreground">{datumTijd(r.tijd)}</span> · {r.wat}{" "}
                    <span className="text-muted-foreground">({r.door})</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">Alles staat op het tabblad Logboek.</p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
