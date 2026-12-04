"use client";

import { useEffect, useState } from "react";
import { CheckCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { NIEUW, ongezien, perMaand, type NieuwItem, type NieuwSoort } from "@/lib/nieuw";
import { markeerGezien, useGezien } from "@/lib/nieuw-gezien";
import { NieuwKaart } from "./nieuw-kaart";

type Filter = "alles" | NieuwSoort;

const FILTERS: { value: Filter; label: string }[] = [
  { value: "alles", label: "Alles" },
  { value: "nieuwe-tool", label: "Nieuwe tools" },
  { value: "nieuw-in", label: "Nieuwe functies" },
  { value: "verbeterd", label: "Verbeteringen" },
];

/**
 * Alle meldingen per maand, met filters op soort. Bij openen gaan ze op
 * gezien; wat bij binnenkomst nieuw was, houdt zijn stip tot je weggaat.
 */
export function NieuwTijdlijn({ items }: { items: NieuwItem[] }) {
  const gezien = useGezien();
  const [nieuwBijBinnenkomst, setNieuwBijBinnenkomst] = useState<Set<string> | null>(null);
  const [filter, setFilter] = useState<Filter>("alles");

  useEffect(() => {
    if (gezien === null || nieuwBijBinnenkomst !== null) return;
    setNieuwBijBinnenkomst(new Set(ongezien(items, gezien).map((i) => i.id)));
    // Ids die uit de lijst zijn gehaald, hoeven niet meer bewaard te worden.
    markeerGezien(
      items.map((i) => i.id),
      NIEUW.map((i) => i.id)
    );
  }, [gezien, items, nieuwBijBinnenkomst]);

  const zichtbaar = filter === "alles" ? items : items.filter((i) => i.soort === filter);
  const groepen = perMaand(zichtbaar);

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Filter op soort" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => {
            const aantal = f.value === "alles" ? items.length : items.filter((i) => i.soort === f.value).length;
            if (aantal === 0 && f.value !== "alles") return null;
            const actief = filter === f.value;
            return (
              <button
                key={f.value}
                type="button"
                onClick={() => setFilter(f.value)}
                aria-pressed={actief}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                  actief
                    ? "border-psv-red-primary bg-psv-red-primary text-psv-white"
                    : "border-border bg-card text-muted-foreground hover:border-psv-red-primary hover:text-foreground"
                )}
              >
                {f.label} <span className={actief ? "opacity-80" : "opacity-60"}>({aantal})</span>
              </button>
            );
          })}
        </div>
        {nieuwBijBinnenkomst !== null && nieuwBijBinnenkomst.size > 0 && (
          // De meldingen staan al op gezien; dit haalt alleen de stippen van dit bezoek weg.
          <button
            type="button"
            onClick={() => setNieuwBijBinnenkomst(new Set())}
            className="inline-flex items-center gap-1.5 font-heading text-sm uppercase tracking-wide text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <CheckCheck className="h-4 w-4" />
            Alles gelezen
          </button>
        )}
      </div>

      {groepen.length === 0 ? (
        <p className="text-muted-foreground">Er zijn nog geen meldingen.</p>
      ) : (
        <div className="space-y-10">
          {groepen.map((groep) => (
            <section key={groep.maand} aria-labelledby={`maand-${groep.maand}`}>
              <h2
                id={`maand-${groep.maand}`}
                className="mb-4 border-b border-border pb-2 font-heading text-xl uppercase tracking-wide"
              >
                {groep.maand}
              </h2>
              <ol className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {groep.items.map((item) => (
                  <li key={item.id}>
                    <NieuwKaart item={item} isNieuw={nieuwBijBinnenkomst?.has(item.id) ?? false} />
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
