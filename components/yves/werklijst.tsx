"use client";

import { useState } from "react";
import { Check, ChevronDown, ExternalLink, Loader2, Send, X } from "lucide-react";

import { formatAnswer } from "@/components/chat-opmaak";
import { Button } from "@/components/ui/button";
import { euro } from "@/lib/yves/advertentiesets";
import type { Aanbeveling, Besluit } from "@/lib/yves/analyse";
import { actieSamenvatting, cpaRegel, cpaTrend, isOpen, kanDoorvoeren, linkVoor, type Toon } from "@/lib/yves/werklijst";
import { cn } from "@/lib/utils";

import { STATUS_LABEL } from "./akkoord-kaart";
import { datumTijd } from "./analyse-status";

/** Eén regel in de werklijst: een aanbeveling uit de analyse of een voorstel uit de chat. */
export interface WerkItem {
  a: Aanbeveling;
  bron: "analyse" | "chat";
}

const TOON: Record<Toon, string> = { goed: "text-success", slecht: "text-error", neutraal: "text-muted-foreground" };

/**
 * De werklijst: per advertentieset één regel met de cijfers, de actie en de
 * knoppen. Uitklappen voor de onderbouwing. Wat met één klik kan, vink je aan
 * om in één keer door te voeren.
 */
export function Werklijst({
  items,
  onBesluit,
  bezigMet,
  selecteerbaar = true,
}: {
  items: WerkItem[];
  onBesluit: (item: WerkItem, besluit: Besluit) => Promise<void>;
  bezigMet: string | null;
  selecteerbaar?: boolean;
}) {
  const [gekozen, setGekozen] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [batch, setBatch] = useState(false);

  const kiesbaar = items.filter((i) => kanDoorvoeren(i.a));
  const keuze = kiesbaar.filter((i) => gekozen.has(i.a.id));

  function wissel(id: string) {
    setGekozen((g) => {
      const n = new Set(g);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async function voerDoor(lijst: WerkItem[]) {
    const tekst = [
      lijst.length === 1 ? "Deze wijziging doorvoeren in Meta?" : `Deze ${lijst.length} wijzigingen doorvoeren in Meta?`,
      ...lijst.map((i) => `- ${i.a.advertentieset || i.a.titel}: ${actieSamenvatting(i.a)}`),
      "Er gaat precies naar Meta wat onder Details staat.",
    ].join("\n");
    if (!window.confirm(tekst)) return;
    setBatch(true);
    try {
      for (const i of lijst) await onBesluit(i, "doorvoeren");
    } finally {
      setBatch(false);
      setGekozen(new Set());
    }
  }

  if (!items.length) return null;
  const bezig = (i: WerkItem) => batch || bezigMet === i.a.id;

  return (
    <div className="rounded-md border border-border bg-card">
      <div className="hidden grid-cols-[1.5rem_minmax(0,2.2fr)_5rem_7.5rem_4.5rem_minmax(0,2fr)_14rem] items-center gap-3 border-b border-border px-3 py-2 font-heading text-xs uppercase tracking-wide text-muted-foreground md:grid">
        <span />
        <span>Advertentieset</span>
        <span>Besteed</span>
        <span>CPA</span>
        <span>Trend</span>
        <span>Actie</span>
        <span className="text-right">Besluit</span>
      </div>
      <ul>
        {items.map((i) => {
          const a = i.a;
          const c = a.cijfers;
          const cpa = c ? cpaRegel(c) : null;
          const trend = c ? cpaTrend(c) : null;
          const link = linkVoor(a);
          const uitgeklapt = open === a.id;
          return (
            <li key={a.id} className="border-b border-border last:border-0">
              <div className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 px-3 py-2.5 text-sm md:grid-cols-[1.5rem_minmax(0,2.2fr)_5rem_7.5rem_4.5rem_minmax(0,2fr)_14rem] md:items-center">
                <span className="pt-0.5 md:pt-0">
                  {selecteerbaar && kanDoorvoeren(a) && (
                    <input
                      type="checkbox"
                      aria-label={`${a.advertentieset || a.titel} selecteren`}
                      checked={gekozen.has(a.id)}
                      onChange={() => wissel(a.id)}
                      className="h-4 w-4 accent-[hsl(var(--primary))]"
                    />
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setOpen(uitgeklapt ? null : a.id)}
                  className="min-w-0 text-left"
                  aria-expanded={uitgeklapt}
                >
                  <span className="flex items-center gap-1.5">
                    <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 transition-transform", uitgeklapt && "rotate-180")} />
                    <span className="truncate font-bold">{a.advertentieset || a.titel}</span>
                  </span>
                  <span className="block truncate pl-5 text-xs text-muted-foreground">
                    {i.bron === "chat" ? "Voorstel uit de chat" : a.campagne}
                    {a.status !== "open" && ` · ${STATUS_LABEL[a.status]}`}
                  </span>
                </button>
                {/* Op een smal scherm staan de cijfers op één regel onder de naam. */}
                {c && cpa && (
                  <span className="col-start-2 text-xs md:hidden">
                    {euro(c.besteed)} · <span className={TOON[cpa.toon]}>{cpa.cpa}</span>
                    {cpa.doel && ` (${cpa.doel})`}
                    {trend && <span className={TOON[trend.toon]}> · {trend.pijl} {trend.tekst}</span>}
                  </span>
                )}
                <span className="hidden md:block">{c ? euro(c.besteed) : ""}</span>
                <span className="hidden md:block">
                  {cpa && (
                    <>
                      <span className={TOON[cpa.toon]} title={c?.resultaat ? `Per "${c.resultaat}"` : undefined}>
                        {cpa.cpa}
                      </span>
                      {cpa.doel && <span className="block text-xs text-muted-foreground">{cpa.doel}</span>}
                    </>
                  )}
                </span>
                <span className={cn("hidden md:block", trend && TOON[trend.toon])}>{trend && `${trend.pijl} ${trend.tekst}`}</span>
                <span className="col-start-2 text-xs md:col-start-auto md:text-sm">
                  {actieSamenvatting(a)}
                  {a.uitvoering === "zelf" && <span className="tag tag--outlined ml-1.5 align-middle">Zelf</span>}
                </span>
                <span className="col-start-3 row-start-1 flex items-center justify-end gap-1 md:col-start-auto md:row-start-auto">
                  {isOpen(a) && kanDoorvoeren(a) && (
                    <Button size="sm" onClick={() => voerDoor([i])} disabled={bezig(i)} title="Doorvoeren">
                      {bezig(i) ? <Loader2 className="animate-spin" /> : <Send />}
                      <span className="sr-only md:not-sr-only">{a.status === "mislukt" ? "Opnieuw" : "Doorvoeren"}</span>
                    </Button>
                  )}
                  {isOpen(a) && (!kanDoorvoeren(a) || a.status === "mislukt") && (
                    <Button size="icon" variant="outline" onClick={() => onBesluit(i, "gedaan")} disabled={bezig(i)} title="Zelf gedaan" className="h-9 w-9">
                      <Check />
                    </Button>
                  )}
                  {isOpen(a) && (
                    <Button size="icon" variant="ghost" onClick={() => onBesluit(i, "afwijzen")} disabled={bezig(i)} title="Afwijzen" className="h-9 w-9">
                      <X />
                    </Button>
                  )}
                  {link && (
                    <a
                      href={link}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Openen in Ads Manager"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  )}
                </span>
              </div>
              {uitgeklapt && (
                <div className="space-y-2 bg-muted/40 px-3 pb-3 pl-11 pt-1 text-sm leading-relaxed">
                  <p className="font-bold">{a.titel}</p>
                  {a.onderbouwing && <div>{formatAnswer(a.onderbouwing)}</div>}
                  {a.wijziging && (
                    <p>
                      <strong>Wijziging:</strong> {a.wijziging}
                    </p>
                  )}
                  {c && (
                    <p className="text-xs text-muted-foreground">
                      {c.resultaat && `CPA per "${c.resultaat}" · `}
                      {a.dagenOnline > 0 && `${a.dagenOnline} dagen online · `}
                      {c.budget && `${c.budget.soort === "dag" ? "Dagbudget" : "Looptijdbudget"} ${euro(c.budget.euro)} op de ${c.budget.niveau} · `}
                      {c.ctr !== null && `CTR ${c.ctr.toFixed(2).replace(".", ",")}% · `}
                      {c.frequentie !== null && `frequentie ${c.frequentie.toFixed(1).replace(".", ",")}`}
                    </p>
                  )}
                  {a.argumenten && (
                    <details className="text-xs">
                      <summary className="cursor-pointer text-muted-foreground">Details: wat er naar Meta gaat (budget in centen)</summary>
                      <pre className="mt-1 overflow-x-auto rounded-md bg-muted p-2 font-mono">{JSON.stringify(a.argumenten, null, 2)}</pre>
                    </details>
                  )}
                  {a.melding && (
                    <p className={cn("text-xs", a.status === "mislukt" ? "text-error" : "text-muted-foreground")}>Meta gaf: {a.melding}</p>
                  )}
                  {a.besluitOp && (
                    <p className="text-xs text-muted-foreground">
                      {a.status !== "open" && STATUS_LABEL[a.status]} door {a.besluitDoor} op {datumTijd(a.besluitOp)}
                    </p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {selecteerbaar && keuze.length > 0 && (
        <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-3 py-2">
          <span className="text-sm">{keuze.length} geselecteerd</span>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setGekozen(new Set())} disabled={batch}>
              Selectie wissen
            </Button>
            <Button size="sm" onClick={() => voerDoor(keuze)} disabled={batch}>
              {batch ? <Loader2 className="animate-spin" /> : <Send />}
              {keuze.length} doorvoeren
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
