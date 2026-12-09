"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { formatAnswer } from "@/components/chat-opmaak";
import type { Besluit, Voorstel } from "@/lib/yves/analyse";

import { AkkoordKaart, beslisOverVoorstel } from "./akkoord-kaart";
import { AnalyseBalk, type AnalyseStand } from "./analyse-status";

/**
 * Voorstellen uit de chat en aanbevelingen per advertentieset uit de laatste
 * analyse. Per stuk beslis je zelf: doorvoeren (binnen de grenzen van de
 * knop), zelf gedaan (in Ads Manager) of afwijzen.
 */
export function Aanbevelingen({ stand }: { stand: AnalyseStand }) {
  const { analyse } = stand;
  return (
    <div className="space-y-4">
      <ChatVoorstellen />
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
            analyse.aanbevelingen.map((a) => (
              <AkkoordKaart
                key={a.id}
                a={a}
                bezig={stand.bezigMet === a.id}
                onBesluit={(id, b) => stand.besluit(id, b)}
              />
            ))
          )}
        </>
      )}
    </div>
  );
}

/**
 * De voorstellen die de chat klaarzette: eerst die nog open staan. Zo raak je
 * een voorstel niet kwijt als je de chat sluit.
 */
function ChatVoorstellen() {
  const [voorstellen, setVoorstellen] = useState<Voorstel[] | null>(null);
  const [fout, setFout] = useState<string | null>(null);
  const [bezigMet, setBezigMet] = useState<string | null>(null);
  const [kaartFout, setKaartFout] = useState<{ id: string; fout: string } | null>(null);

  useEffect(() => {
    fetch("/api/yves/paid-ads/voorstellen", { cache: "no-store" })
      .then(async (r) => {
        const b = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(b.error || "De voorstellen konden niet worden gelezen.");
        setVoorstellen(b.voorstellen ?? []);
      })
      .catch((err) => setFout(err instanceof Error ? err.message : "De voorstellen konden niet worden gelezen."));
  }, []);

  const besluit = useCallback(async (id: string, b: Besluit) => {
    setBezigMet(id);
    setKaartFout(null);
    try {
      const nieuw = await beslisOverVoorstel(id, b);
      setVoorstellen((v) => v?.map((x) => (x.id === id ? { ...x, ...nieuw } : x)) ?? null);
    } catch (err) {
      setKaartFout({ id, fout: err instanceof Error ? err.message : "Het besluit kon niet worden opgeslagen." });
    } finally {
      setBezigMet(null);
    }
  }, []);

  if (fout) return <div className="alert alert--error text-sm">{fout}</div>;
  if (!voorstellen?.length) return null;
  const open = (v: Voorstel) => v.status === "open" || v.status === "mislukt";
  const gesorteerd = [...voorstellen.filter(open), ...voorstellen.filter((v) => !open(v))];

  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-heading text-lg uppercase leading-tight">Voorstellen uit de chat</h2>
        <p className="text-xs text-muted-foreground">
          Wijzigingen waar iemand in de chat om vroeg. Er gebeurt niets tot je op Doorvoeren klikt.
        </p>
      </div>
      {gesorteerd.map((v) => (
        <AkkoordKaart
          key={v.id}
          a={v}
          bezig={bezigMet === v.id}
          onBesluit={besluit}
          fout={kaartFout?.id === v.id ? kaartFout.fout : null}
        />
      ))}
    </section>
  );
}
