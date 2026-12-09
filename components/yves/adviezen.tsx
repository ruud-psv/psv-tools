"use client";

import { useState } from "react";
import { Check, Copy, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ONDERWERP_LABEL, adviesTekst, adviezenPerCampagne, type Advies } from "@/lib/yves/analyse";

import { AnalyseBalk, type AnalyseStand } from "./analyse-status";

/**
 * Adviezen per campagne om door te geven aan de opdrachtgever (zoals
 * Kaartverkoop, FANclub of Museum & Tours): nieuwe creatives, budget, extra
 * copy. Uit dezelfde analyse als de aanbevelingen.
 */
export function Adviezen({ stand }: { stand: AnalyseStand }) {
  const { analyse } = stand;
  const datum = analyse
    ? new Date(analyse.gemaakt).toLocaleDateString("nl-NL", { timeZone: "Europe/Amsterdam", day: "numeric", month: "long", year: "numeric" })
    : "";

  return (
    <div className="space-y-4">
      <AnalyseBalk stand={stand} />
      {stand.laden ? (
        <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Laatste analyse ophalen…
        </p>
      ) : !analyse ? (
        <p className="text-sm text-muted-foreground">Nog geen analyse. Start er hierboven een.</p>
      ) : analyse.adviezen.length === 0 ? (
        <p className="text-sm text-muted-foreground">Geen adviezen voor opdrachtgevers in deze analyse.</p>
      ) : (
        adviezenPerCampagne(analyse.adviezen).map(([campagne, adviezen]) => (
          <Campagne key={campagne} campagne={campagne} adviezen={adviezen} datum={datum} />
        ))
      )}
    </div>
  );
}

function Campagne({ campagne, adviezen, datum }: { campagne: string; adviezen: Advies[]; datum: string }) {
  const [gekopieerd, setGekopieerd] = useState(false);

  async function kopieer() {
    try {
      await navigator.clipboard.writeText(adviesTekst(campagne, adviezen, datum));
      setGekopieerd(true);
      setTimeout(() => setGekopieerd(false), 2000);
    } catch {
      window.alert("Kopiëren lukte niet. Selecteer de tekst en kopieer hem zelf.");
    }
  }

  return (
    <section className="rounded-md border border-border bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-heading text-lg uppercase leading-tight">{campagne}</h3>
        <Button size="sm" variant="outline" onClick={kopieer}>
          {gekopieerd ? <Check /> : <Copy />}
          {gekopieerd ? "Gekopieerd" : "Kopieer voor opdrachtgever"}
        </Button>
      </div>
      <ul className="mt-3 space-y-4">
        {adviezen.map((a, i) => (
          <li key={i} className="text-sm leading-relaxed">
            <span className="tag tag--outlined mb-1">{ONDERWERP_LABEL[a.onderwerp]}</span>
            <p className="font-bold">{a.advies}</p>
            {a.onderbouwing && <p className="text-muted-foreground">{a.onderbouwing}</p>}
            {a.voorstellen.length > 0 && (
              <ul className="mt-1 list-disc pl-5">
                {a.voorstellen.map((v, j) => (
                  <li key={j}>{v}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
