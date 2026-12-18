"use client";

import { useState } from "react";
import { Ban, Loader2, RotateCcw, Wallet, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { amsterdamTijdstip, momentTekst, type PlanningSet } from "@/lib/yves/planning";
import { euroUitCenten, periodeKort, periodeTekst, soortVan, type TijdelijkBudget } from "@/lib/yves/tijdelijk-budget";
import { cn } from "@/lib/utils";

export interface BudgetStand {
  lopend: TijdelijkBudget[];
  mislukt: TijdelijkBudget[];
}

/** De korte stand van een tijdelijk budget in de kop van de advertentieset. */
export function budgetKort(b: TijdelijkBudget, nu: Date): string {
  const bedrag = `${euroUitCenten(b.budget)}${soortVan(b) === "looptijd" ? " looptijd" : ""}`;
  return b.status === "verhoogd" ? `${bedrag} tot ${momentTekst(b.tot, nu).tekst}` : `${bedrag} vanaf ${momentTekst(b.van, nu).tekst}`;
}

/**
 * Het formulier voor een tijdelijk ander dag- of looptijdbudget op één
 * advertentieset, op één regel: bedrag, van en tot en met. Na bevestigen plant
 * de server het in; de cron zet het budget aan het begin en het eind.
 */
export function BudgetFormulier({
  set,
  onKlaar,
  onSluit,
}: {
  set: PlanningSet;
  onKlaar: (body: { budgetten?: BudgetStand }, tekst: string) => void;
  onSluit: () => void;
}) {
  const [euro, setEuro] = useState("");
  const [van, setVan] = useState({ datum: "", tijd: "09:00" });
  const [tot, setTot] = useState({ datum: "", tijd: "23:59" });
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);

  const bedrag = Number(euro.replace(",", "."));
  const vanTijd = van.datum ? amsterdamTijdstip(van.datum, van.tijd) : null;
  const totTijd = tot.datum ? amsterdamTijdstip(tot.datum, tot.tijd) : null;
  const compleet = Number.isFinite(bedrag) && bedrag > 0 && vanTijd && totTijd;

  const looptijd = set.budgetSoort === "looptijd";
  const huidig = looptijd ? set.looptijdbudget : set.dagbudget;
  const soort = looptijd ? ("looptijd" as const) : ("dag" as const);

  async function plan() {
    if (!compleet || huidig === null) return;
    const centen = Math.round(bedrag * 100);
    const tekst = [
      `Tijdelijk budget voor ${set.naam}?`,
      `- ${periodeTekst({ budget: centen, van: vanTijd, tot: totTijd, soort }, huidig)}`,
      looptijd
        ? "PSV Tools zet het looptijdbudget aan het begin op dit bedrag en aan het eind terug. Meta geeft in die periode dus sneller (of langzamer) uit; daarna is er minder (of meer) over."
        : "PSV Tools zet het dagbudget aan het begin op dit bedrag en aan het eind terug.",
      "Pas je het tussendoor zelf aan, dan blijft dat staan.",
    ].join("\n");
    if (!window.confirm(tekst)) return;
    setBezig(true);
    setFout(null);
    try {
      const res = await fetch("/api/yves/paid-ads/planning/budget", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ advertentieset: set.id, euro: bedrag, van, tot }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Inplannen lukte niet.");
      onKlaar(body, `Tijdelijk budget ingepland: ${periodeTekst({ budget: centen, van: vanTijd, tot: totTijd, soort }, huidig)}.`);
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Inplannen lukte niet.");
    } finally {
      setBezig(false);
    }
  }

  return (
    <div className="space-y-2 border-t border-border px-4 py-2 sm:px-5">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">{looptijd ? "Looptijdbudget" : "Dagbudget"}</span>
        <Input
          inputMode="decimal"
          value={euro}
          onChange={(e) => setEuro(e.target.value)}
          placeholder={huidig !== null ? String(huidig / 100) : "€"}
          aria-label={looptijd ? "Nieuw looptijdbudget in euro" : "Nieuw dagbudget in euro"}
          className="h-8 w-20"
        />
        <span className="text-muted-foreground">van</span>
        <Input type="date" aria-label="Van datum" value={van.datum} onChange={(e) => setVan({ ...van, datum: e.target.value })} className="h-8 w-36" />
        <Input type="time" aria-label="Van tijd" value={van.tijd} onChange={(e) => setVan({ ...van, tijd: e.target.value })} className="h-8 w-28" />
        <span className="text-muted-foreground">t/m</span>
        <Input type="date" aria-label="Tot en met datum" value={tot.datum} onChange={(e) => setTot({ ...tot, datum: e.target.value })} className="h-8 w-36" />
        <Input type="time" aria-label="Tot en met tijd" value={tot.tijd} onChange={(e) => setTot({ ...tot, tijd: e.target.value })} className="h-8 w-28" />
        <Button size="sm" className="h-8" onClick={plan} disabled={!compleet || bezig}>
          {bezig ? <Loader2 className="animate-spin" /> : <Wallet />}
          Inplannen
        </Button>
        <button type="button" onClick={onSluit} title="Sluiten" className="text-muted-foreground hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>
      {((van.datum && !vanTijd) || (tot.datum && !totTijd)) && (
        <p className="text-xs text-error">Dit tijdstip bestaat niet. Kies een andere tijd.</p>
      )}
      {fout && <p className="text-xs text-error">{fout}</p>}
    </div>
  );
}

/** Eén tijdelijk budget in de lijst Ingepland, met Annuleren of (als het loopt) Nu terugzetten. */
export function BudgetRegel({
  b,
  nu,
  bezig,
  onAnnuleer,
}: {
  b: TijdelijkBudget;
  nu: Date;
  bezig: boolean;
  onAnnuleer: (b: TijdelijkBudget) => void;
}) {
  const loopt = b.status === "verhoogd";
  const binnenkort = momentTekst(loopt ? b.tot : b.van, nu).binnenkort;
  return (
    <li className="grid grid-cols-[1rem_minmax(0,1fr)_2rem] items-center gap-x-2 py-1.5 text-sm sm:grid-cols-[1rem_15rem_minmax(0,1fr)_7rem_2rem]">
      <Wallet className="h-3.5 w-3.5 text-muted-foreground" />
      <span className={cn("truncate", binnenkort && "text-warning")}>{periodeKort(b)}</span>
      <span className="col-start-2 truncate sm:col-start-auto">{b.advertentieset}</span>
      <span className="col-start-2 text-muted-foreground sm:col-start-auto">
        {b.oorspronkelijk !== undefined ? `${euroUitCenten(b.oorspronkelijk)} → ` : ""}
        {euroUitCenten(b.budget)}
        {soortVan(b) === "looptijd" ? " totaal" : ""}
      </span>
      <Button
        size="icon"
        variant="ghost"
        className="col-start-3 row-start-1 h-8 w-8 sm:col-start-auto sm:row-start-auto"
        onClick={() => onAnnuleer(b)}
        disabled={bezig}
        title={loopt ? "Nu terugzetten" : "Annuleren"}
        aria-label={loopt ? `${b.advertentieset}: nu terugzetten` : `${b.advertentieset}: annuleren`}
      >
        {loopt ? <RotateCcw /> : <Ban />}
      </Button>
    </li>
  );
}
